import { linkedSessionMetrics } from "../packages/analytics/session-metrics.js";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { listIncidentCenter } from "../apps/admin/incident-center.js";
import { listIncidents } from "../apps/admin/incidents.js";

test("T4 • central continua a lista filtrada do projeto antes e depois do arquivamento", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    options: "-c timezone=America/Sao_Paulo",
  });
  const project = randomUUID();
  const other = randomUUID();
  const foreign = randomUUID();
  const projectName = "Projeto homônimo";
  const filters = {
    status: "closed",
    domain: "copia.test",
    from: "2024-02-29",
    to: "2024-02-29",
  } as const;
  // A ordem dos UUIDs contraria a cronologia, salvo no empate final.
  const ids = Array.from({ length: 51 }, () => randomUUID()).sort();
  [ids[49], ids[50]] = [ids[50], ids[49]];

  async function compare(archived: boolean) {
    const list = await listIncidents(db, project, filters);
    expect(list?.map((item) => item.id)).toEqual(ids.slice(0, 50));
    const first = await listIncidentCenter(db, { project, ...filters });
    expect(first.items).toEqual(
      list?.map((item) => ({
        ...item,
        sessionMetrics: linkedSessionMetrics(0, 0),
        projectId: project,
        projectName,
        archived,
      })),
    );
    if (!first.nextCursor) throw Error("Faltou o cursor para o 51º incidente");
    const next = await listIncidentCenter(db, {
      project,
      ...filters,
      cursor: first.nextCursor,
    });
    expect(next.nextCursor).toBeNull();
    expect(next.items).toMatchObject([
      {
        id: ids[50],
        projectId: project,
        projectName,
        archived,
        hostname: filters.domain,
      },
    ]);
    expect([...first.items, ...next.items].map((item) => item.id)).toEqual(ids);
  }

  try {
    await db.query("BEGIN");
    await db.query(
      `INSERT INTO projects(id, name, original_origin) VALUES
       ($1,$3,'http://127.0.0.1:5010'), ($2,$3,'http://127.0.0.1:5011')`,
      [project, other, projectName],
    );
    // Os dois últimos empatam no limite da página. Os demais diferem em microssegundos.
    await db.query(
      `INSERT INTO incidents(id, project_id, hostname, opened_at, closed_at)
       SELECT id, $1, $2,
              timestamptz '2024-02-29 00:00:00.123456+00'
                + greatest(50 - n, 0) * interval '1 microsecond',
              '2024-03-02 00:00:00+00'
       FROM unnest($3::uuid[]) WITH ORDINALITY AS batch(id,n)`,
      [project, filters.domain, ids],
    );
    // Cada registro abaixo viola apenas um filtro, inclusive nas bordas UTC.
    await db.query(
      `INSERT INTO incidents(id, project_id, hostname, opened_at, closed_at) VALUES
       ($4,$2,$3,'2024-02-29 23:59:59.999999+00','2024-03-02 00:00:00+00'),
       (gen_random_uuid(),$1,$3,'2024-02-29 12:00:00+00',NULL),
       (gen_random_uuid(),$1,'loja.copia.test','2024-02-29 12:00:00+00','2024-03-02 00:00:00+00'),
       (gen_random_uuid(),$1,$3,'2024-02-28 23:59:59.999999+00','2024-03-02 00:00:00+00'),
       (gen_random_uuid(),$1,$3,'2024-03-01 00:00:00+00','2024-03-02 00:00:00+00')`,
      [project, other, filters.domain, foreign],
    );
    await compare(false);
    await db.query("UPDATE projects SET archived=true WHERE id=$1", [project]);
    await compare(true);

    const isolated = await listIncidents(db, other, filters);
    expect(isolated?.map((item) => item.id)).toEqual([foreign]);
    expect(
      await listIncidentCenter(db, { project: other, ...filters }),
    ).toEqual({
      items: isolated?.map((item) => ({
        ...item,
        sessionMetrics: linkedSessionMetrics(0, 0),
        projectId: other,
        projectName,
        archived: false,
      })),
      nextCursor: null,
    });
  } finally {
    try {
      await db.query("ROLLBACK");
    } finally {
      await db.end();
    }
  }
});
