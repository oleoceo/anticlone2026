import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { incidentDetails } from "../apps/admin/incidents.js";

test("T4 • cronologia privada por ocorrência, empates UTC e expurgo", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  // Todas as consultas sequenciais usam a mesma sessão e a mesma transação.
  const db = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    options: "-c timezone=America/Sao_Paulo",
  });
  const project = randomUUID();
  const other = randomUUID();
  const installation = randomUUID();
  const incident = randomUUID();
  const previous = randomUUID();
  const outside = randomUUID();
  const marker = randomUUID();
  const opened = { kind: "opened", at: "2025-06-01T00:00:00.123Z" };
  const first = { kind: "firstReceived", at: opened.at };
  const last = { kind: "lastReceived", at: "2025-06-01T00:00:05.456Z" };
  const queued = { kind: "queued", at: "2025-06-01T00:00:01.123Z" };
  const attempted = { kind: "attempted", at: "2025-06-01T00:00:02.123Z" };
  const sent = { kind: "sent", at: "2025-06-01T00:00:03.123Z" };
  const closed = { kind: "closed", at: last.at };

  async function timeline() {
    const detail = await incidentDetails(db, project, incident);
    expect(detail).not.toBeNull();
    expect(JSON.stringify(detail)).not.toContain(marker);
    return detail?.timeline;
  }

  async function receive(source: string, at: string) {
    await db.query(
      `WITH inserted AS (
         INSERT INTO observations(installation_id, source, event_id, payload, received_at)
         VALUES ($1, $2, gen_random_uuid(), jsonb_build_object(
           'private', $3::text, 'observedAt', '2020-01-01T00:00:00.000Z'
         ), $4)
         RETURNING installation_id, source, event_id
       )
       INSERT INTO incident_evidence(project_id, incident_id, installation_id, source, event_id)
       SELECT $5, $6, installation_id, source, event_id FROM inserted`,
      [installation, source, marker, at, project, incident],
    );
  }

  try {
    await db.query("BEGIN");
    await db.query(
      "INSERT INTO projects(id, original_origin) VALUES ($1,$3), ($2,$3)",
      [project, other, "http://127.0.0.1:5010"],
    );
    await db.query("INSERT INTO installations(id, project_id) VALUES ($1,$2)", [
      installation,
      project,
    ]);
    await db.query(
      `INSERT INTO incidents(id, project_id, hostname, opened_at, closed_at) VALUES
       ($1,$2,'copia.test',$3,NULL),
       ($4,$2,'copia.test','2025-04-01 00:00:00+00','2025-05-01 00:00:00+00'),
       ($5,$6,'copia.test',$3,NULL)`,
      [incident, project, opened.at, previous, outside, other],
    );
    expect(await timeline()).toStrictEqual([opened]);
    expect(await incidentDetails(db, other, incident)).toBeNull();
    expect(await incidentDetails(db, project, outside)).toBeNull();

    // Nem outro tipo de alerta nem outra ocorrência do mesmo host entram na cronologia.
    await db.query(
      `INSERT INTO outbox(incident_id, type, created_at, attempted_at, sent_at) VALUES
       ($1,'extra','2025-06-02 00:00:00+00','2025-06-03 00:00:00+00','2025-06-04 00:00:00+00'),
       ($2,'initial','2025-04-02 00:00:00+00',NULL,NULL),
       ($3,'initial','2025-06-05 00:00:00+00',NULL,NULL)`,
      [incident, previous, outside],
    );
    await receive("runtime", first.at);
    await receive("legacy", first.at);
    expect(await timeline()).toStrictEqual([first, opened]);

    // A precisão pública é de milissegundos, inclusive para desempate.
    await receive("runtime", "2025-06-01T00:00:00.123999Z");
    expect(await timeline()).toStrictEqual([first, opened]);
    await receive("runtime", last.at);
    await db.query(
      "INSERT INTO outbox(incident_id, type, created_at) VALUES ($1,'initial',$2)",
      [incident, queued.at],
    );
    expect(await timeline()).toStrictEqual([last, queued, first, opened]);
    await db.query(
      "UPDATE outbox SET attempted_at=$2 WHERE incident_id=$1 AND type='initial'",
      [incident, attempted.at],
    );
    expect(await timeline()).toStrictEqual([
      last,
      attempted,
      queued,
      first,
      opened,
    ]);
    await db.query(
      "UPDATE outbox SET sent_at=$2 WHERE incident_id=$1 AND type='initial'",
      [incident, sent.at],
    );
    await db.query("UPDATE incidents SET closed_at=$2 WHERE id=$1", [
      incident,
      closed.at,
    ]);
    expect(await timeline()).toStrictEqual([
      closed,
      last,
      sent,
      attempted,
      queued,
      first,
      opened,
    ]);

    await db.query(
      "UPDATE outbox SET created_at=$2, attempted_at=$2, sent_at=$2 WHERE incident_id=$1 AND type='initial'",
      [incident, last.at],
    );
    const tied = [
      closed,
      { ...sent, at: last.at },
      { ...attempted, at: last.at },
      { ...queued, at: last.at },
    ];
    expect(await timeline()).toStrictEqual([...tied, last, first, opened]);
    await db.query("DELETE FROM observations WHERE installation_id=$1", [
      installation,
    ]);
    expect(await timeline()).toStrictEqual([...tied, opened]);
  } finally {
    try {
      await db.query("ROLLBACK");
    } finally {
      await db.end();
    }
  }
});
