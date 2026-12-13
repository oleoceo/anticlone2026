import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { listNotifications } from "../apps/admin/notification-history.js";

test("T4 • histórico global, cursor em microssegundos e totais por projeto antes dos filtros", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    options: "-c timezone=America/Sao_Paulo",
  });
  const project = randomUUID();
  const archived = randomUUID();
  const recipient = "owner@example.test";
  const queued = Array.from({ length: 52 }, () => randomUUID())
    .sort()
    .reverse();
  const [older, ...tied] = queued;
  const legacy = randomUUID();
  const delivered = randomUUID();
  const rejected = randomUUID();
  const uncertain = randomUUID();
  const paused = randomUUID();
  const accepted = randomUUID();
  try {
    // A sessão única mantém a base global estável mesmo com outras suítes em paralelo.
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    const baseline = await listNotifications(db, {});
    await db.query(
      `INSERT INTO projects(id, name, original_origin, archived) VALUES
       ($1,'Principal','http://127.0.0.1:5010',false),
       ($2,'Arquivo','http://127.0.0.1:5011',true)`,
      [project, archived],
    );
    // 51 empates. O UUID maior pertence ao alerta um microssegundo mais antigo.
    await db.query(
      `WITH inserted AS (
         INSERT INTO incidents(project_id, hostname, opened_at)
         SELECT $1, id::text || '.test', '2025-01-01 00:00:00+00'
         FROM unnest($2::uuid[]) AS ids(id) RETURNING id, hostname
       )
       INSERT INTO outbox(id, incident_id, created_at)
       SELECT ids.id, inserted.id, timestamptz '2025-02-01 03:00:00.123456+03'
         - CASE WHEN ids.id=$3 THEN interval '1 microsecond' ELSE interval '0' END
       FROM inserted JOIN unnest($2::uuid[]) AS ids(id) ON inserted.hostname=ids.id::text || '.test'`,
      [project, queued, older],
    );
    const ids = [legacy, delivered, rejected, uncertain, paused, accepted];
    const occurrences = ids.map(() => randomUUID());
    await db.query(
      `WITH inserted AS (
         INSERT INTO incidents(id, project_id, hostname, opened_at, closed_at)
         SELECT id, CASE WHEN n <= 4 THEN $1::uuid ELSE $2::uuid END,
                'copia.test', '2025-01-01 00:00:00+00','2025-01-31 00:00:00+00'
         FROM unnest($4::uuid[]) WITH ORDINALITY AS ids(id,n) RETURNING id
       )
       INSERT INTO outbox(id, incident_id, created_at, attempted_at, sent_at)
       SELECT ids.alert, inserted.id, timestamptz '2025-01-02 00:00:00+00' + n * interval '1 second',
              CASE WHEN n <> 5 THEN timestamptz '2025-01-03 00:00:00+00' END,
              CASE WHEN n IN (2,6) THEN timestamptz '2025-01-04 00:00:00+00' END
       FROM inserted JOIN unnest($3::uuid[], $4::uuid[]) WITH ORDINALITY AS ids(alert,id,n) USING(id)`,
      [project, archived, ids, occurrences],
    );
    await db.query("INSERT INTO outbox(incident_id,type) VALUES ($1,'extra')", [
      occurrences[0],
    ]);
    await db.query(
      `INSERT INTO notification_attempts(outbox_id, recipient, attempted_at, state, stage, smtp_code, reason, via)
       SELECT id, $4, attempted_at,
              CASE WHEN id=$1 THEN 'rejected' WHEN id=$2 THEN 'uncertain' ELSE 'accepted' END,
              CASE WHEN id=$1 THEN 'recipient' END, CASE WHEN id=$1 THEN 550 END,
              CASE WHEN id=$2 THEN 'transport' END, CASE WHEN id=$3 THEN 'smtp' END
       FROM outbox WHERE id IN ($1,$2,$3)`,
      [rejected, uncertain, accepted, recipient],
    );

    const totals = {
      queued: 52,
      paused: 0,
      uncertain: 2,
      rejected: 1,
      accepted: 1,
    };
    const first = await listNotifications(db, { project });
    expect(first.totals).toEqual(totals);
    expect(first.items.map((row) => row.id)).toEqual(tied.slice(0, 50));
    expect(first.nextCursor).toBe("2025-02-01T00:00:00.123456Z|" + tied[49]);
    const next = await listNotifications(db, {
      project,
      cursor: first.nextCursor!,
    });
    expect(next.totals).toEqual(totals);
    expect(next.items.map((row) => row.id)).toEqual([
      tied[50],
      older,
      uncertain,
      rejected,
      delivered,
      legacy,
    ]);
    expect(next.nextCursor).toBeNull();
    expect(
      next.items.every((row) => row.projectId === project && !row.archived),
    ).toBe(true);

    const failures = await listNotifications(db, {
      project,
      status: "rejected",
    });
    expect(failures.totals).toEqual(totals);
    expect(failures.nextCursor).toBeNull();
    expect(failures.items).toEqual([
      {
        id: rejected,
        incidentId: occurrences[2],
        projectId: project,
        projectName: "Principal",
        archived: false,
        hostname: "copia.test",
        recipient,
        createdAt: "2025-01-02T00:00:03.000Z",
        attemptedAt: "2025-01-03T00:00:00.000Z",
        sentAt: null,
        delivery: "Rejeição permanente",
        failure: {
          kind: "rejected",
          stage: "recipient",
          smtpCode: 550,
          permanence: "permanent",
        },
      },
    ]);
    const unknown = await listNotifications(db, {
      project,
      status: "uncertain",
    });
    expect(unknown.items).toMatchObject([
      {
        id: uncertain,
        recipient,
        failure: { kind: "uncertain", reason: "transport" },
      },
      {
        id: legacy,
        recipient: null,
        failure: null,
        delivery: "Sem confirmação",
      },
    ]);
    expect(
      (await listNotifications(db, { project, status: "accepted" })).items,
    ).toMatchObject([
      { id: delivered, recipient: null, delivery: "Entregue localmente" },
    ]);
    const archive = await listNotifications(db, {
      project: archived,
      status: "paused",
    });
    expect(archive.totals).toEqual({
      queued: 0,
      paused: 1,
      uncertain: 0,
      rejected: 0,
      accepted: 1,
    });
    expect(archive.items).toMatchObject([
      {
        id: paused,
        projectId: archived,
        projectName: "Arquivo",
        archived: true,
        recipient: null,
        delivery: "Fila pausada",
      },
    ]);
    expect(
      (await listNotifications(db, { project: archived, status: "accepted" }))
        .items,
    ).toMatchObject([
      {
        id: accepted,
        archived: true,
        recipient,
        delivery: "Entregue localmente",
      },
    ]);
    const queue = await listNotifications(db, {
      project,
      status: "queued",
      cursor: first.nextCursor!,
    });
    expect(queue.items.map((row) => row.id)).toEqual([tied[50], older]);
    expect(queue.totals).toEqual(totals);
    const global = await listNotifications(db, {});
    for (const key of [
      "queued",
      "paused",
      "uncertain",
      "rejected",
      "accepted",
    ] as const) {
      expect(global.totals[key]).toBe(
        baseline.totals[key] + totals[key] + archive.totals[key],
      );
    }
  } finally {
    try {
      await db.query("ROLLBACK");
    } finally {
      await db.end();
    }
  }
});
