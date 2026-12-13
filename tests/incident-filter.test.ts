import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { listIncidents } from "../apps/admin/incidents.js";

test("T4 • filtros de incidentes antes do limite, abertura UTC e isolamento", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({
    connectionString: process.env.DATABASE_URL,
    options: "-c timezone=America/Sao_Paulo",
  });
  const project = randomUUID();
  const other = randomUUID();
  const domain = "copia.test";
  const range = { from: "2024-02-29", to: "2024-02-29" };
  const before = randomUUID();
  const [low, high] = [randomUUID(), randomUUID()].sort();
  const active = randomUUID();
  const subdomain = randomUUID();
  const last = randomUUID();
  const after = randomUUID();
  const outside = randomUUID();
  try {
    await db.query(
      "INSERT INTO projects(id, original_origin) VALUES ($1,$3), ($2,$3)",
      [project, other, "http://127.0.0.1:5010"],
    );
    // O encerramento não determina a inclusão no período de abertura.
    await db.query(
      `INSERT INTO incidents(id, project_id, hostname, opened_at, closed_at) VALUES
       ($4, $1, $3, '2024-02-28 23:59:59.999999+00', '2024-02-29 01:00:00+00'),
       ($5, $1, 'COPIA.TEST.', '2024-02-29 00:00:00+00', '2024-03-02 00:00:00+00'),
       ($6, $1, $3, '2024-02-29 00:00:00+00', '2024-03-02 00:00:00+00'),
       ($7, $1, $3, '2024-02-29 12:00:00+00', NULL),
       ($8, $1, 'loja.copia.test', '2024-02-29 16:00:00+00', '2024-03-02 00:00:00+00'),
       ($9, $1, $3, '2024-02-29 23:59:59.999999+00', '2024-03-02 00:00:00+00'),
       ($10, $1, $3, '2024-03-01 00:00:00+00', '2024-03-02 00:00:00+00'),
       ($11, $2, $3, '2024-02-29 18:00:00+00', '2024-03-02 00:00:00+00')`,
      [
        project,
        other,
        domain,
        before,
        low,
        high,
        active,
        subdomain,
        last,
        after,
        outside,
      ],
    );
    // Os 51 mais recentes ocultariam todas as correspondências se o corte viesse primeiro.
    const newer = Array.from({ length: 51 }, () => randomUUID());
    await db.query(
      `INSERT INTO incidents(id, project_id, hostname, opened_at, closed_at)
       SELECT id, $1, 'outro.test', timestamptz '2024-04-01 00:00:00+00' + n * interval '1 second',
              '2024-04-02 00:00:00+00'
       FROM unnest($2::uuid[]) WITH ORDINALITY AS recent(id, n)`,
      [project, newer],
    );

    const ids = async (filters?: Parameters<typeof listIncidents>[2]) =>
      (await listIncidents(db, project, filters))?.map((row) => row.id);
    const latest = newer.slice(1).reverse();
    expect(await ids()).toEqual(latest);
    expect(await ids({ status: "closed" })).toEqual(latest);
    expect(await ids({ status: "active" })).toEqual([active]);
    expect(await ids({ domain })).toEqual([
      after,
      last,
      active,
      high,
      low,
      before,
    ]);
    expect(await ids(range)).toEqual([last, subdomain, active, high, low]);

    const filters = { ...range, domain, status: "closed" } as const;
    expect(await ids(filters)).toEqual([last, high, low]);
    expect(await ids({ ...filters, status: "active" })).toEqual([active]);
    expect(await ids({ ...filters, domain: "ausente.test" })).toEqual([]);
    expect(
      (await listIncidents(db, other, filters))?.map((row) => row.id),
    ).toEqual([outside]);
    expect(await listIncidents(db, randomUUID(), filters)).toBeNull();
    // Ao retirar o mais recente dos encerrados, o 51º deve entrar na lista.
    await db.query("UPDATE incidents SET closed_at = NULL WHERE id = $1", [
      latest[0],
    ]);
    expect(await ids({ status: "closed" })).toEqual(
      newer.slice(0, 50).reverse(),
    );
  } finally {
    try {
      await db.query("DELETE FROM incidents WHERE project_id IN ($1,$2)", [
        project,
        other,
      ]);
      await db.query("DELETE FROM projects WHERE id IN ($1,$2)", [
        project,
        other,
      ]);
    } finally {
      await db.end();
    }
  }
});
