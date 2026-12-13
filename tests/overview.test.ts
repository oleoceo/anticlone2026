import { Pool } from "pg";
import { expect, test } from "vitest";
import { overview } from "../apps/admin/overview.js";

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
      projects: 1,
      active: 0,
      opened: 0,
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
      projects: 1,
      active: 2,
      opened: 2,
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
      projects: 1,
      active: 6,
      opened: 6,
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
