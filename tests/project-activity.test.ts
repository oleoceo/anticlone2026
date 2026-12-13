import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import {
  projectActivity,
  type ProjectActivity,
} from "../apps/admin/inactivity.js";

test("T4 • atividade por instalação no projeto, limites UTC, arquivo e expurgo", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const project = randomUUID();
  const other = randomUUID();
  const both = randomUUID();
  const legacy = randomUUID();
  const old = randomUUID();
  const empty = randomUUID();
  const foreign = randomUUID();
  const activity = (hours: ProjectActivity["hours"]) =>
    projectActivity(db, project, hours);
  const zero = {
    recent: 0,
    inactive: 0,
    runtimeRecent: 0,
    legacyRecent: 0,
    runtimeAt: null,
    legacyAt: null,
  };
  const checkedAt = expect.stringMatching(
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/,
  );
  try {
    await db.query("BEGIN");
    await db.query("SET LOCAL TIME ZONE 'America/Sao_Paulo'");
    expect(await activity(24)).toBeNull();
    expect(await projectActivity(db, "inválido", 24)).toBeNull();
    for (const value of ["24", null, [24], 0, 1.5, 169])
      await expect(projectActivity(db, project, value)).rejects.toThrow(
        TypeError,
      );
    await db.query(
      "INSERT INTO projects(id,original_origin) VALUES ($1,$3),($2,$3)",
      [project, other, "http://127.0.0.1:5010"],
    );
    expect(await activity(24)).toEqual({
      ...zero,
      hours: 24,
      checkedAt,
      total: 0,
      unknown: 0,
    });
    await db.query(
      `INSERT INTO installations(id,project_id) VALUES
       ($1,$6),($2,$6),($3,$6),($4,$6),($5,$7)`,
      [both, legacy, old, empty, foreign, project, other],
    );
    const signals = await db.query<{
      installation_id: string;
      source: string;
      received_at: Date;
    }>(
      `INSERT INTO observations(installation_id,source,event_id,payload,received_at) VALUES
       ($1,'runtime',gen_random_uuid(),'{}',now() - interval '10 minutes'),
       ($1,'runtime',gen_random_uuid(),'{}',now() - interval '20 minutes'),
       ($1,'legacy',gen_random_uuid(),'{}',now() - interval '30 minutes'),
       ($2,'legacy',gen_random_uuid(),'{}',now() - interval '2 hours'),
       ($3,'runtime',gen_random_uuid(),'{}',now() - interval '30 hours'),
       ($4,'legacy',gen_random_uuid(),'{}',now() + interval '1 day'),
       ($5,'runtime',gen_random_uuid(),'{}',now()),
       ($5,'legacy',gen_random_uuid(),'{}',now())
       RETURNING installation_id,source,received_at`,
      [both, legacy, old, empty, foreign],
    );
    const latest = (id: string, source: string) =>
      signals.rows
        .filter((row) => row.installation_id === id && row.source === source)
        .map((row) => row.received_at.toISOString())
        .sort()
        .at(-1);
    const summary = {
      hours: 24,
      checkedAt,
      total: 4,
      recent: 2,
      inactive: 1,
      unknown: 1,
      runtimeRecent: 1,
      legacyRecent: 2,
      runtimeAt: latest(both, "runtime"),
      legacyAt: latest(both, "legacy"),
    };
    expect(await activity(24)).toEqual(summary);
    expect(await activity(1)).toEqual({
      ...summary,
      hours: 1,
      recent: 1,
      inactive: 2,
      legacyRecent: 1,
    });
    expect(await activity(168)).toEqual({
      ...summary,
      hours: 168,
      recent: 3,
      inactive: 0,
      runtimeRecent: 2,
    });
    await db.query("UPDATE projects SET archived=true WHERE id=$1", [project]);
    expect(await activity(24)).toEqual(summary);
    await db.query("DELETE FROM observations WHERE installation_id=$1", [both]);
    expect(await activity(24)).toEqual({
      ...summary,
      recent: 1,
      unknown: 2,
      runtimeRecent: 0,
      legacyRecent: 1,
      runtimeAt: latest(old, "runtime"),
      legacyAt: latest(legacy, "legacy"),
    });
    await db.query(
      "DELETE FROM observations WHERE installation_id IN ($1,$2,$3)",
      [legacy, old, empty],
    );
    expect(await activity(24)).toEqual({
      ...zero,
      hours: 24,
      checkedAt,
      total: 4,
      unknown: 4,
    });
    expect(await projectActivity(db, other, 24)).toEqual({
      hours: 24,
      checkedAt,
      total: 1,
      recent: 1,
      inactive: 0,
      unknown: 0,
      runtimeRecent: 1,
      legacyRecent: 1,
      runtimeAt: latest(foreign, "runtime"),
      legacyAt: latest(foreign, "legacy"),
    });

    // Como em inactivity.test.ts, a visão usa o instante da consulta, sem depender de esperas.
    await db.query(
      "CREATE TEMP TABLE offsets(installation_id uuid, source text, delta interval)",
    );
    await db.query(`CREATE TEMP VIEW observations AS
      SELECT installation_id, source, statement_timestamp() + delta AS received_at FROM offsets`);
    for (const hours of [1, 24, 168] as const) {
      await db.query("DELETE FROM offsets");
      await db.query(
        `INSERT INTO offsets VALUES
         ($1,'runtime',-make_interval(hours => $4)),
         ($2,'legacy',interval '0'),
         ($3,'runtime',-make_interval(hours => $4) - interval '1 microsecond'),
         ($5,'legacy',interval '1 microsecond')`,
        [both, legacy, old, hours, empty],
      );
      const edge = await activity(hours);
      expect(edge).toEqual({
        hours,
        checkedAt,
        total: 4,
        recent: 2,
        inactive: 1,
        unknown: 1,
        runtimeRecent: 1,
        legacyRecent: 1,
        runtimeAt: checkedAt,
        legacyAt: edge?.checkedAt,
      });
      expect(Date.parse(edge!.checkedAt) - Date.parse(edge!.runtimeAt!)).toBe(
        hours * 3_600_000,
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
