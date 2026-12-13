import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { listAlerts } from "../apps/admin/alerts.js";

test("T4 • histórico local isolado, entrega, ordem e limite", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const project = randomUUID();
  const other = randomUUID();
  const incidentId = randomUUID();
  const id = randomUUID();
  try {
    await db.query("BEGIN");
    expect(await listAlerts(db, "inválido")).toBeNull();
    expect(await listAlerts(db, project)).toBeNull();
    await db.query(
      "INSERT INTO projects (id,original_origin) VALUES ($1,$3),($2,$3)",
      [project, other, "http://127.0.0.1:5010"],
    );
    await db.query(
      "INSERT INTO incidents (id,project_id,hostname,opened_at) VALUES ($1,$2,'127.0.0.1','2025-01-01')",
      [incidentId, project],
    );
    await db.query(
      "INSERT INTO outbox (incident_id,type) VALUES ($1,'extra')",
      [incidentId],
    );
    expect(await listAlerts(db, project)).toEqual([]);
    await db.query(
      "INSERT INTO outbox (id,incident_id,created_at) VALUES ($1,$2,'2026-01-01 02:00:00.123+02')",
      [id, incidentId],
    );
    expect(await listAlerts(db, other)).toEqual([]);
    const queued = {
      id,
      incidentId,
      hostname: "127.0.0.1",
      createdAt: "2026-01-01T00:00:00.123Z",
      attemptedAt: null,
      sentAt: null,
      failure: null,
      delivery: "Na fila",
    };
    expect(await listAlerts(db, project)).toEqual([queued]);
    await db.query(
      "UPDATE outbox SET attempted_at='2026-01-01 02:01+02' WHERE id=$1",
      [id],
    );
    const attempted = {
      ...queued,
      attemptedAt: "2026-01-01T00:01:00.000Z",
      delivery: "Sem confirmação",
    };
    expect(await listAlerts(db, project)).toEqual([attempted]);
    await db.query(
      "UPDATE outbox SET sent_at='2026-01-01 02:02+02' WHERE id=$1",
      [id],
    );
    const older = await db.query<{ id: string }>(
      `WITH inserted AS (
         INSERT INTO incidents (project_id,hostname,opened_at,closed_at)
         SELECT $1,'127.0.0.1','2024-01-01','2024-01-02' FROM generate_series(1,50)
         RETURNING id
       )
       INSERT INTO outbox (incident_id,created_at)
       SELECT id,'2024-01-01' FROM inserted RETURNING id`,
      [project],
    );
    const alerts = await listAlerts(db, project);
    expect(alerts?.[0]).toEqual({
      ...attempted,
      sentAt: "2026-01-01T00:02:00.000Z",
      delivery: "Entregue localmente",
    });
    const ids = older.rows
      .map((row) => row.id)
      .sort()
      .reverse();
    expect(alerts?.map((alert) => alert.id)).toEqual([id, ...ids.slice(0, 49)]);
  } finally {
    await db.query("ROLLBACK");
    await db.end();
  }
});
