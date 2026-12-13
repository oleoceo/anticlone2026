import { Pool } from "pg";
import { expect, test } from "vitest";
import { installationActivity } from "../apps/admin/inactivity.js";

test("T4 • inatividade por instalação, fonte e janela após expurgo", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const project = crypto.randomUUID();
  const other = crypto.randomUUID();
  const id = crypto.randomUUID();
  const sibling = crypto.randomUUID();
  const foreign = crypto.randomUUID();
  const activity = (hours: unknown) =>
    installationActivity(db, project, id, hours);
  try {
    await db.query("BEGIN");
    await db.query("SET LOCAL TIME ZONE 'America/Sao_Paulo'");
    await db.query(
      `INSERT INTO projects (id, original_origin)
       VALUES ($1, 'https://a.test'), ($2, 'https://b.test')`,
      [project, other],
    );
    await db.query(
      "INSERT INTO installations VALUES ($1,$4), ($2,$4), ($3,$5)",
      [id, sibling, foreign, project, other],
    );
    for (const value of ["1", null, undefined, true, [24], NaN, 0, 1.5, 169])
      await expect(activity(value)).rejects.toThrow(TypeError);
    for (const invalid of ["invalid", crypto.randomUUID()]) {
      expect(await installationActivity(db, invalid, id, 1)).toBeNull();
      expect(await installationActivity(db, project, invalid, 1)).toBeNull();
    }
    expect(await installationActivity(db, other, id, 1)).toBeNull();
    expect(await installationActivity(db, project, foreign, 1)).toBeNull();

    await db.query(
      `INSERT INTO observations (installation_id, source, event_id, payload, received_at)
       VALUES ($1, 'runtime', gen_random_uuid(), '{}', statement_timestamp()),
              ($2, 'legacy', gen_random_uuid(), '{}', statement_timestamp()),
              ($3, 'runtime', gen_random_uuid(), '{}', statement_timestamp() + interval '1 day')`,
      [sibling, foreign, id],
    );
    const unknown = { state: "unknown", runtimeAt: null, legacyAt: null };
    expect(await activity(1)).toMatchObject(unknown);

    const signals = await db.query<{ source: string; received_at: Date }>(
      `INSERT INTO observations (installation_id, source, event_id, payload, received_at)
       VALUES ($1, 'runtime', gen_random_uuid(), '{}', statement_timestamp() - interval '30 hours'),
              ($1, 'legacy', gen_random_uuid(), '{}', statement_timestamp() - interval '2 hours'),
              ($1, 'legacy', gen_random_uuid(), '{}', statement_timestamp() - interval '3 hours')
       RETURNING source, received_at`,
      [id],
    );
    const latest = (source: string) =>
      signals.rows
        .filter((row) => row.source === source)
        .map((row) => row.received_at.toISOString())
        .sort()
        .at(-1);
    expect(await activity(1)).toEqual({
      hours: 1,
      runtimeRecent: false,
      legacyRecent: false,
      checkedAt: expect.stringMatching(
        /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/,
      ),
      runtimeAt: latest("runtime"),
      legacyAt: latest("legacy"),
      state: "inactive",
    });
    expect(await activity(24)).toMatchObject({
      hours: 24,
      state: "recent",
      legacyRecent: true,
      runtimeRecent: false,
    });
    await db.query(
      "DELETE FROM observations WHERE installation_id = $1 AND source = 'legacy'",
      [id],
    );
    expect(await activity(24)).toMatchObject({
      state: "inactive",
      legacyAt: null,
    });
    expect(await activity(168)).toMatchObject({ hours: 168, state: "recent" });
    await db.query("DELETE FROM observations WHERE installation_id = $1", [id]);
    expect(await activity(168)).toMatchObject(unknown);

    // A visão temporária compartilha o instante da própria consulta sob teste.
    await db.query(`CREATE TEMP VIEW observations AS
      SELECT i.id AS installation_id, v.source, statement_timestamp() + v.delta AS received_at
      FROM public.installations i CROSS JOIN (VALUES
        ('runtime', interval '-1 hour'),
        ('legacy', interval '1 microsecond')
      ) AS v(source, delta)`);
    const edge = await activity(1);
    expect(edge).toMatchObject({
      state: "recent",
      runtimeRecent: true,
      legacyAt: null,
    });
    expect(Date.parse(edge!.checkedAt) - Date.parse(edge!.runtimeAt!)).toBe(
      3600000,
    );
    await db.query(`CREATE OR REPLACE TEMP VIEW observations AS
      SELECT id AS installation_id, 'legacy'::text AS source,
             statement_timestamp() - interval '1 hour 1 microsecond' AS received_at
      FROM public.installations`);
    expect(await activity(1)).toMatchObject({ state: "inactive" });
    await db.query(`CREATE OR REPLACE TEMP VIEW observations AS
      SELECT id AS installation_id, 'runtime'::text AS source,
             statement_timestamp() AS received_at
      FROM public.installations`);
    const now = await activity(1);
    expect(now).toMatchObject({ state: "recent", runtimeAt: now?.checkedAt });
  } finally {
    await db.query("ROLLBACK");
    await db.end();
  }
});
