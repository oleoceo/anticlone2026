import { Pool } from "pg";
import { expect, test } from "vitest";
import { projectSummary } from "../apps/admin/summary.js";

test("T4 • resumo por projeto e intervalo UTC independente por métrica", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const project = crypto.randomUUID();
  const other = crypto.randomUUID();
  const before = "2026-03-01T00:00:00.099Z";
  const from = "2026-03-01T00:00:00.100Z";
  const inside = "2026-03-01T00:00:00.199Z";
  const to = "2026-03-01T00:00:00.200Z";
  try {
    await db.query("BEGIN");
    await db.query(
      `INSERT INTO projects (id, original_origin)
       VALUES ($1, 'https://a.test'), ($2, 'https://b.test')`,
      [project, other],
    );
    expect(await projectSummary(db, project, from, to)).toEqual({
      runtime: 0,
      legacy: 0,
      incidents: 0,
      delivered: 0,
    });
    for (const id of ["invalid", crypto.randomUUID()]) {
      expect(await projectSummary(db, id, from, to)).toBeNull();
    }
    for (const invalid of [
      "invalid",
      "2026-02-29T00:00:00.000Z",
      "2026-03-01T00:00:00Z",
      "2026-03-01T00:00:00.100+00:00",
      to,
    ]) {
      expect(await projectSummary(db, project, invalid, to)).toBeNull();
    }
    expect(await projectSummary(db, project, to, from)).toBeNull();
    expect(await projectSummary(db, project, from, "invalid")).toBeNull();

    const a = crypto.randomUUID();
    const b = crypto.randomUUID();
    const foreign = crypto.randomUUID();
    await db.query(
      "INSERT INTO installations VALUES ($1,$4), ($2,$4), ($3,$5)",
      [a, b, foreign, project, other],
    );
    for (const row of [
      [a, "runtime", before],
      [a, "runtime", from],
      [b, "runtime", inside],
      [b, "legacy", from],
      [a, "legacy", to],
      [foreign, "legacy", inside],
    ]) {
      await db.query(
        `INSERT INTO observations (installation_id, source, event_id, payload, received_at)
         VALUES ($1, $2, gen_random_uuid(), '{}', $3)`,
        row,
      );
    }
    for (const [owner, opened, sent] of [
      [project, before, from],
      [project, from, to],
      [project, inside, null],
      [project, to, null],
      [other, from, inside],
    ]) {
      const id = crypto.randomUUID();
      await db.query(
        "INSERT INTO incidents (id, project_id, hostname, opened_at) VALUES ($1,$2,$3,$4)",
        [id, owner, id + ".test", opened],
      );
      await db.query(
        `INSERT INTO outbox (incident_id, type, sent_at)
         VALUES ($1, 'initial', $2), ($1, 'reminder', $3)`,
        [id, sent, inside],
      );
    }
    expect(await projectSummary(db, project, from, to)).toEqual({
      runtime: 2,
      legacy: 1,
      incidents: 2,
      delivered: 1,
    });
  } finally {
    try {
      await db.query("ROLLBACK");
    } finally {
      await db.end();
    }
  }
});
