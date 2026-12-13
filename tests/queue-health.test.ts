import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import {
  getQueueHealth,
  type QueueHealth,
} from "../apps/admin/queue-health.js";

async function fixture(
  run: (
    db: Pool,
    baseline: QueueHealth,
    project: string,
    installation: string,
  ) => Promise<void>,
) {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    await db.query("SET LOCAL TIME ZONE 'America/Sao_Paulo'");
    const project = randomUUID();
    const installation = randomUUID();
    await db.query(
      "INSERT INTO projects(id,original_origin) VALUES ($1,'http://127.0.0.1:5010')",
      [project],
    );
    await db.query("INSERT INTO installations(id,project_id) VALUES ($1,$2)", [
      installation,
      project,
    ]);
    const baseline = await getQueueHealth(db);
    expect(new Date(baseline.checkedAt).toISOString()).toBe(baseline.checkedAt);
    await run(db, baseline, project, installation);
  } finally {
    try {
      await db.query("ROLLBACK");
    } finally {
      await db.end();
    }
  }
}

test("T4 • saúde da fila distingue disponibilidade, reservas vencidas e quarentena", async () => {
  await fixture(async (db, baseline, _, installation) => {
    // O gatilho de observations cria um job por evento.
    const ids = Array.from({ length: 7 }, () => randomUUID());
    await db.query(
      `INSERT INTO observations(installation_id,source,event_id,payload)
       SELECT $1,'runtime',event,'{}' FROM unnest($2::uuid[]) AS events(event)`,
      [installation, ids],
    );
    const oldest = new Date(
      Date.parse(baseline.oldestPendingJobAt ?? baseline.checkedAt) - 86400000,
    ).toISOString();
    await db.query(
      `UPDATE jobs j SET
         status = CASE WHEN n IN (4,5) THEN 'leased' WHEN n=6 THEN 'quarantined'
                       WHEN n=7 THEN 'done' ELSE 'pending' END,
         available_at = CASE WHEN n=1 THEN $3::timestamptz
                             WHEN n=2 THEN now() - interval '1 second'
                             WHEN n=3 THEN now() + interval '1 day'
                             ELSE $3::timestamptz - interval '1 day' END,
         lease_token = CASE WHEN n IN (4,5) THEN gen_random_uuid() END,
         lease_until = CASE WHEN n=4 THEN now() - interval '1 second'
                            WHEN n=5 THEN now() + interval '1 day' END
       FROM unnest($2::uuid[]) WITH ORDINALITY AS events(event,n)
       WHERE j.installation_id=$1 AND j.event_id=event`,
      [installation, ids, oldest],
    );
    expect(await getQueueHealth(db)).toEqual({
      ...baseline,
      checkedAt: expect.any(String),
      oldestPendingJobAt: oldest,
      pendingJobsReady: baseline.pendingJobsReady + 2,
      expiredLeases: baseline.expiredLeases + 1,
      quarantinedJobs: baseline.quarantinedJobs + 1,
    });
  });
});

test("T4 • elegibilidade do alerta inicial, horários UTC e reconciliação sem mutação", async () => {
  await fixture(async (db, baseline, project, installation) => {
    const oldest = new Date(
      Date.parse(baseline.oldestQueuedAt ?? baseline.checkedAt) - 86400000,
    ).toISOString();
    const ids = Array.from({ length: 7 }, () => randomUUID());
    await db.query(
      `INSERT INTO incidents(id,project_id,hostname,opened_at)
       SELECT id,$1,id::text || '.test',$3::timestamptz - interval '2 days'
       FROM unnest($2::uuid[]) AS incidents(id)`,
      [project, ids, oldest],
    );
    await db.query(
      `INSERT INTO outbox(incident_id,created_at) VALUES ($1,$2)`,
      [ids[0], oldest],
    );
    expect((await getQueueHealth(db)).oldestQueuedAt).toBe(
      baseline.oldestQueuedAt,
    );
    await db.query(
      "UPDATE outbox SET installation_id=$2 WHERE incident_id=$1",
      [ids[0], installation],
    );
    expect((await getQueueHealth(db)).oldestQueuedAt).toBe(oldest);
    await db.query("UPDATE projects SET alerts_paused=true WHERE id=$1", [
      project,
    ]);
    expect((await getQueueHealth(db)).oldestQueuedAt).toBe(
      baseline.oldestQueuedAt,
    );
    await db.query(
      "UPDATE projects SET alerts_paused=false, archived=true WHERE id=$1",
      [project],
    );
    expect((await getQueueHealth(db)).oldestQueuedAt).toBe(
      baseline.oldestQueuedAt,
    );
    await db.query("UPDATE projects SET archived=false WHERE id=$1", [project]);

    const { rows } = await db.query<{
      incident_id: string;
      attempted_at: Date;
      sent_at: Date | null;
    }>(
      `INSERT INTO outbox(incident_id,installation_id,created_at,attempted_at,sent_at)
       SELECT id,$1,$3::timestamptz - interval '1 day',
              statement_timestamp() - n * interval '1 second',
              CASE WHEN n=6 THEN statement_timestamp() END
       FROM unnest($2::uuid[]) WITH ORDINALITY AS incidents(id,n)
       RETURNING incident_id, attempted_at, sent_at`,
      [installation, ids.slice(1), oldest],
    );
    await db.query(
      `INSERT INTO notification_attempts(outbox_id,recipient,attempted_at,state,stage,smtp_code,reason,receipt_at,via)
       SELECT a.id,'owner@example.test',a.attempted_at,
              CASE WHEN n=1 THEN 'pending' WHEN n IN (2,3) THEN 'uncertain'
                   WHEN n IN (4,5) THEN 'rejected' ELSE 'accepted' END,
              CASE WHEN n IN (4,5) THEN 'recipient' END,
              CASE WHEN n=4 THEN 450 WHEN n=5 THEN 550 END,
              CASE WHEN n IN (2,3) THEN 'transport' END,
              CASE WHEN n=2 THEN statement_timestamp() END,
              CASE WHEN n=6 THEN 'smtp' END
       FROM outbox a JOIN unnest($1::uuid[]) WITH ORDINALITY AS events(incident,n)
         ON a.incident_id=incident WHERE a.type='initial'`,
      [ids.slice(1)],
    );
    await db.query(
      `INSERT INTO outbox(incident_id,installation_id,type,created_at,attempted_at,sent_at)
       VALUES ($1,$2,'extra',$3::timestamptz - interval '1 day',NULL,NULL),
              ($4,$2,'extra',now(),statement_timestamp(),statement_timestamp())`,
      [ids[0], installation, oldest, ids[1]],
    );
    const attempted = rows
      .find((row) => row.incident_id === ids[1])!
      .attempted_at.toISOString();
    const accepted = rows
      .find((row) => row.incident_id === ids[6])!
      .sent_at!.toISOString();
    const expected = {
      ...baseline,
      checkedAt: expect.any(String),
      oldestQueuedAt: oldest,
      lastAttemptAt: [baseline.lastAttemptAt, attempted]
        .filter(Boolean)
        .sort()
        .at(-1),
      lastAcceptedAt: [baseline.lastAcceptedAt, accepted]
        .filter(Boolean)
        .sort()
        .at(-1),
      pendingReconciliation: baseline.pendingReconciliation + 1,
      unfinishedAttempts: baseline.unfinishedAttempts + 1,
      temporaryRejected: baseline.temporaryRejected + 1,
      permanentRejected: baseline.permanentRejected + 1,
    };
    expect(await getQueueHealth(db)).toEqual(expected);
    const receipt = await db.query(
      `SELECT t.state, t.receipt_at IS NOT NULL AS received, a.sent_at
       FROM outbox a JOIN notification_attempts t ON t.outbox_id=a.id
       WHERE a.incident_id=$1 AND a.type='initial'`,
      [ids[2]],
    );
    expect(receipt.rows).toEqual([
      { state: "uncertain", received: true, sent_at: null },
    ]);
    await db.query(
      `UPDATE notification_attempts SET smtp_code=499
       WHERE outbox_id=(SELECT id FROM outbox WHERE incident_id=$1 AND type='initial')`,
      [ids[5]],
    );
    expect(await getQueueHealth(db)).toEqual({
      ...expected,
      temporaryRejected: baseline.temporaryRejected + 2,
      permanentRejected: baseline.permanentRejected,
    });
  });
});
