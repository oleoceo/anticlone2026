import { Pool } from "pg";
import { expect, test } from "vitest";
import { overview } from "../apps/admin/overview.js";

const emptyAction = {
  evaluated: 0,
  eligible: 0,
  selected: 0,
  attempted: 0,
  redirected: 0,
  arrived: 0,
};
const unavailable = {
  coverage: "unavailable",
  unlinkedEvidence: 0,
  sessions: null,
  eligible: null,
  mitigated: null,
  mitigationRate: null,
};
const emptyCoverage = {
  complete: 0,
  partial: 0,
  unverified: 0,
  runtimeAt: null,
  legacyAt: null,
};

test("T4 • visão geral por projeto, estado e período móvel em UTC", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const project = crypto.randomUUID();
  const other = crypto.randomUUID();
  try {
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    await db.query("SET LOCAL TIME ZONE 'America/Sao_Paulo'");
    const baseline = await overview(db, null, 7);
    expect(baseline).toBeTruthy();
    for (const id of ["", "invalid", crypto.randomUUID()])
      expect(await overview(db, id, 7)).toBeNull();
    for (const days of [0, 8, 30.5, 91, NaN])
      expect(await overview(db, null, days)).toBeNull();

    await db.query(
      `INSERT INTO projects (id, original_origin, name)
       VALUES ($1, 'https://a.test', 'Alpha'), ($2, 'https://b.test', 'Beta')`,
      [project, other],
    );
    expect(await overview(db, project, 7)).toEqual({
      trend: expect.any(Array),
      projects: 1,
      active: 0,
      opened: 0,
      coverage: emptyCoverage,
      arrivals: { page: 0, conversion: 0 },
      actionSessions: { page: emptyAction, conversion: emptyAction },
      estimate: {
        parameters: null,
        arrivals: 0,
        included: 0,
        sales: null,
        revenueCents: null,
        breakdown: [],
      },
      sessionMetrics: unavailable,
      recent: [],
    });

    const {
      rows: [{ now }],
    } = await db.query<{ now: Date }>("SELECT now()");
    const day = 86_400_000;
    async function insert(owner: string, age: number, closed = false) {
      const id = crypto.randomUUID();
      const hostname = id + ".test";
      await db.query(
        `INSERT INTO incidents (id, project_id, hostname, opened_at, closed_at)
         VALUES ($1, $2, $3, now() - $4::bigint * interval '1 millisecond',
                 CASE WHEN $5 THEN now() END)`,
        [id, owner, hostname, age, closed],
      );
      return {
        id,
        projectId: owner,
        projectName: owner === project ? "Alpha" : "Beta",
        hostname,
        openedAt: new Date(now.getTime() - age).toISOString(),
        closedAt: closed ? now.toISOString() : null,
      };
    }

    await insert(project, 90 * day + 1);
    await insert(project, 90 * day, true);
    await insert(project, 30 * day, true);
    await insert(project, 7 * day + 1, true);
    await insert(project, -day);
    const edge = await insert(project, 7 * day);
    const latest = await insert(project, 0, true);
    expect(await overview(db, project, 7)).toEqual({
      trend: expect.any(Array),
      projects: 1,
      active: 2,
      opened: 2,
      coverage: emptyCoverage,
      arrivals: { page: 0, conversion: 0 },
      actionSessions: { page: emptyAction, conversion: emptyAction },
      estimate: {
        parameters: null,
        arrivals: 0,
        included: 0,
        sales: null,
        revenueCents: null,
        breakdown: [],
      },
      sessionMetrics: unavailable,
      recent: [latest, edge],
    });
    expect(await overview(db, project, 30)).toMatchObject({
      active: 2,
      opened: 4,
    });
    expect(await overview(db, project, 90)).toMatchObject({
      active: 2,
      opened: 5,
    });

    const tied = [];
    for (let i = 0; i < 5; i++) tied.push(await insert(other, day));
    tied.sort((a, b) => b.id.localeCompare(a.id));
    const first = await insert(other, 1);
    expect(await overview(db, other, 7)).toEqual({
      trend: expect.any(Array),
      projects: 1,
      active: 6,
      opened: 6,
      coverage: emptyCoverage,
      arrivals: { page: 0, conversion: 0 },
      actionSessions: { page: emptyAction, conversion: emptyAction },
      estimate: {
        parameters: null,
        arrivals: 0,
        included: 0,
        sales: null,
        revenueCents: null,
        breakdown: [],
      },
      sessionMetrics: unavailable,
      recent: [first, ...tied.slice(0, 4)],
    });
    const all = await overview(db, null, 7);
    expect(all).toMatchObject({
      projects: baseline!.projects + 2,
      active: baseline!.active + 8,
      opened: baseline!.opened + 8,
    });
    if (!baseline!.opened)
      expect(all?.recent).toEqual([latest, first, ...tied.slice(0, 3)]);
  } finally {
    try {
      await db.query("ROLLBACK");
    } finally {
      await db.end();
    }
  }
});

test("T4 • cobertura por instalação considera todas as observações retidas", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const project = crypto.randomUUID();
  const other = crypto.randomUUID();
  const a = crypto.randomUUID();
  const b = crypto.randomUUID();
  const foreign = crypto.randomUUID();
  try {
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    await db.query("SET LOCAL TIME ZONE 'America/Sao_Paulo'");
    const baseline = (await overview(db, null, 7))!.coverage;
    await db.query(
      `INSERT INTO projects (id, original_origin, name)
       VALUES ($1, 'https://a.test', 'Alpha'), ($2, 'https://b.test', 'Beta')`,
      [project, other],
    );
    await db.query(
      `INSERT INTO installations (id, project_id)
       VALUES ($1,$4), ($2,$4), (gen_random_uuid(),$4), ($3,$5)`,
      [a, b, foreign, project, other],
    );
    expect((await overview(db, project, 7))?.coverage).toEqual({
      ...emptyCoverage,
      unverified: 3,
    });

    const runtimeAt = "2020-02-01T00:00:00.099Z";
    const legacyAt = "2020-02-01T00:00:00.100Z";
    const otherAt = "2021-01-01T00:00:00.000Z";
    for (const row of [
      [a, "runtime", runtimeAt],
      [a, "runtime", "2020-01-31T21:00:00.098-03:00"],
      [b, "legacy", legacyAt],
      [foreign, "legacy", otherAt],
    ]) {
      await db.query(
        `INSERT INTO observations (installation_id, source, event_id, payload, received_at)
         VALUES ($1, $2, gen_random_uuid(), '{}', $3)`,
        row,
      );
    }
    const partial = {
      complete: 0,
      partial: 2,
      unverified: 1,
      runtimeAt,
      legacyAt,
    };
    expect((await overview(db, project, 7))?.coverage).toEqual(partial);
    await db.query(
      `INSERT INTO observations (installation_id, source, event_id, payload, received_at)
       VALUES ($1, 'legacy', gen_random_uuid(), '{}', '2020-01-31T21:00:00.099-03:00')`,
      [a],
    );
    for (const days of [7, 30, 90])
      expect((await overview(db, project, days))?.coverage).toEqual({
        ...partial,
        complete: 1,
        partial: 1,
      });
    expect((await overview(db, other, 7))?.coverage).toEqual({
      ...emptyCoverage,
      partial: 1,
      legacyAt: otherAt,
    });
    expect((await overview(db, null, 7))?.coverage).toEqual({
      complete: baseline.complete + 1,
      partial: baseline.partial + 2,
      unverified: baseline.unverified + 1,
      runtimeAt: [baseline.runtimeAt ?? "", runtimeAt].sort().pop(),
      legacyAt: [baseline.legacyAt ?? "", otherAt].sort().pop(),
    });

    await db.query("DELETE FROM observations WHERE installation_id = $1", [a]);
    expect((await overview(db, project, 7))?.coverage).toEqual({
      ...emptyCoverage,
      partial: 1,
      unverified: 2,
      legacyAt,
    });
  } finally {
    try {
      await db.query("ROLLBACK");
    } finally {
      await db.end();
    }
  }
});
