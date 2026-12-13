import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { overview, type Overview } from "../apps/admin/overview.js";

function checkTrend(
  result: Overview | null,
  from: string,
  to: string,
  openings: string[],
) {
  if (!result) throw Error("Resumo ausente");
  const { trend, opened } = result;
  expect(opened).toBe(openings.length);
  expect(trend.reduce((sum, bucket) => sum + bucket.opened, 0)).toBe(opened);
  const day = 86_400_000;
  const dates = (Date.parse(to) - Date.parse(from)) / day + 1;
  expect(trend.length).toBeGreaterThan(0);
  expect(trend.length).toBeLessThanOrEqual(91);
  if (dates <= 91) expect(trend).toHaveLength(dates);

  let start = from;
  for (const bucket of trend) {
    expect(bucket.from).toBe(start);
    expect(bucket.to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(bucket.to >= bucket.from && bucket.to <= to).toBe(true);
    if (dates <= 91) expect(bucket.to).toBe(bucket.from);
    expect(bucket.opened).toBe(
      openings.filter((date) => date >= bucket.from && date <= bucket.to)
        .length,
    );
    const end = Date.parse(bucket.to);
    expect(new Date(end).toISOString().slice(0, 10)).toBe(bucket.to);
    if (bucket.to !== to)
      start = new Date(end + day).toISOString().slice(0, 10);
  }
  expect(trend.at(-1)?.to).toBe(to);
}

test("T4 • tendência UTC inclui zeros, isola projetos e agrupa períodos extensos", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const project = randomUUID();
  const other = randomUUID();
  const domain = project + ".test";
  const range = { from: "2024-02-28", to: "2024-03-01" };
  const dates = [
    "2024-02-27",
    "2024-02-28",
    "2024-02-28",
    "2024-03-01",
    "2024-03-02",
  ];
  try {
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    await db.query("SET LOCAL TIME ZONE 'America/Sao_Paulo'");
    await db.query(
      "INSERT INTO projects(id,original_origin) VALUES ($1,$3),($2,$3)",
      [project, other, "http://127.0.0.1:5010"],
    );
    checkTrend(await overview(db, project, range), range.from, range.to, []);
    await db.query(
      `INSERT INTO incidents(project_id,hostname,opened_at,closed_at)
       SELECT $1,$2,stamp,'2024-03-03 00:00:00+00'
       FROM unnest(ARRAY[
         '2024-02-27 23:59:59.999999+00',
         '2024-02-28 00:00:00+00',
         '2024-02-28 23:59:59.999999+00',
         '2024-03-01 23:59:59.999999+00',
         '2024-03-02 00:00:00+00'
       ]::timestamptz[]) AS events(stamp)`,
      [project, domain],
    );
    await db.query(
      `INSERT INTO incidents(project_id,hostname,opened_at) VALUES
       ($1,'loja.' || $3,'2024-02-29 01:00:00+00'),
       ($2,$3,'2024-02-29 02:00:00+00')`,
      [project, other, domain],
    );
    const selected = dates.slice(1, 4);
    checkTrend(
      await overview(db, project, range, domain),
      range.from,
      range.to,
      selected,
    );
    checkTrend(await overview(db, project, range), range.from, range.to, [
      ...selected,
      "2024-02-29",
    ]);
    checkTrend(await overview(db, null, range, domain), range.from, range.to, [
      ...selected,
      "2024-02-29",
    ]);
    await db.query("UPDATE projects SET archived=true WHERE id=$1", [other]);
    checkTrend(
      await overview(db, null, range, domain),
      range.from,
      range.to,
      selected,
    );
    for (const [from, to] of [
      ["2024-02-28", "2024-02-28"],
      ["2024-01-01", "2024-03-31"],
      ["2024-01-01", "2024-04-01"],
      ["0001-01-01", "9999-12-31"],
    ]) {
      checkTrend(
        await overview(db, project, { from, to }, domain),
        from,
        to,
        dates.filter((date) => date >= from && date <= to),
      );
    }

    // now() permanece fixo na transação. As duas datas extremas são parciais.
    const rolling = "movel." + domain;
    const {
      rows: [clock],
    } = await db.query<{ today: string; first: string }>(
      `SELECT to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD') AS today,
              to_char((now() - interval '2160 hours') AT TIME ZONE 'UTC','YYYY-MM-DD') AS first`,
    );
    await db.query(
      `INSERT INTO incidents(project_id,hostname,opened_at,closed_at)
       SELECT $1,$2,stamp,stamp FROM unnest(ARRAY[
         now() - interval '2160 hours' - interval '1 microsecond',
         now() - interval '2160 hours', now(), now() + interval '1 microsecond'
       ]) AS events(stamp)`,
      [project, rolling],
    );
    checkTrend(
      await overview(db, project, 90, rolling),
      clock.first,
      clock.today,
      [clock.first, clock.today],
    );
  } finally {
    try {
      await db.query("ROLLBACK");
    } finally {
      await db.end();
    }
  }
});
