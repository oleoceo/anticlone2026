import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { listIncidentCenter } from "../apps/admin/incident-center.js";

test("T4 • central pagina por microssegundo e UUID, filtra antes do limite e isola evidências", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({
    connectionString: process.env.DATABASE_URL,
    options: "-c timezone=America/Sao_Paulo",
  });
  const project = randomUUID();
  const archived = randomUUID();
  const domain = project + ".test";
  const active = randomUUID();
  const external = randomUUID();
  const subdomain = randomUUID();
  const first = randomUUID();
  const second = randomUUID();
  const third = randomUUID();
  const event = randomUUID();
  const day = { from: "2024-02-29", to: "2024-02-29" };
  try {
    await db.query(
      `INSERT INTO projects(id, original_origin, name, archived) VALUES
       ($1,'http://127.0.0.1:5010','Principal',false),
       ($2,'http://127.0.0.1:5011','Arquivo',true)`,
      [project, archived],
    );
    await db.query(
      "INSERT INTO installations(id, project_id) VALUES ($1,$4), ($2,$4), ($3,$5)",
      [first, second, third, project, archived],
    );

    // Os registros 50 e 51 empatam. O 52º tem UUID maior, mas abriu 1 µs antes.
    const newer = Array.from({ length: 49 }, () => randomUUID());
    const [low, high, older] = [
      randomUUID(),
      randomUUID(),
      randomUUID(),
    ].sort();
    await db.query(
      `INSERT INTO incidents(id, project_id, hostname, opened_at, closed_at)
       SELECT id, $1, $2, timestamptz '2024-03-01 00:00:00.123456+00' + n * interval '1 microsecond',
              '2024-03-02 00:00:00+00'
       FROM unnest($3::uuid[]) WITH ORDINALITY AS recent(id,n)`,
      [project, domain, newer],
    );
    await db.query(
      `INSERT INTO incidents(id, project_id, hostname, opened_at, closed_at) VALUES
       ($4,$1,$3,'2024-03-01 00:00:00.123456+00','2024-03-02 00:00:00+00'),
       ($5,$1,$3,'2024-03-01 00:00:00.123456+00','2024-03-02 00:00:00+00'),
       ($6,$1,$3,'2024-03-01 00:00:00.123455+00','2024-03-02 00:00:00+00'),
       ($7,$1,$3,'2024-02-29 00:00:00+00',NULL),
       ($8,$2,$3,'2024-02-29 23:59:59.999999+00',NULL),
       ($9,$1,'loja.' || $3,'2024-02-29 12:00:00+00',NULL)`,
      [
        project,
        archived,
        domain,
        low,
        high,
        older,
        active,
        external,
        subdomain,
      ],
    );

    // O mesmo evento pode aparecer em instalações e fontes distintas.
    await db.query(
      `INSERT INTO observations(installation_id, source, event_id, payload, received_at) VALUES
       ($1,'runtime',$4,'{}','2024-03-01 01:00:00+00'),
       ($2,'runtime',$4,'{}','2024-03-01 02:00:00+00'),
       ($2,'legacy',$4,'{}','2024-03-01 03:00:00+00'),
       ($3,'runtime',$4,'{}','2024-03-01 04:00:00+00')`,
      [first, second, third, event],
    );
    await db.query(
      `INSERT INTO incident_evidence(project_id, incident_id, installation_id, source, event_id) VALUES
       ($1,$2,$3,'runtime',$8), ($1,$2,$4,'runtime',$8),
       ($1,$2,$4,'legacy',$8), ($5,$6,$7,'runtime',$8)`,
      [project, active, first, second, archived, external, third, event],
    );

    // O domínio único permite consultar projetos juntos mesmo com outros testes no banco.
    const page = await listIncidentCenter(db, { domain });
    expect(page.items.map((item) => item.id)).toEqual([
      ...newer.reverse(),
      high,
    ]);
    expect(page.nextCursor).toBeTruthy();
    const next = await listIncidentCenter(db, {
      domain,
      cursor: page.nextCursor!,
    });
    expect(next.items.map((item) => item.id)).toEqual([
      low,
      older,
      external,
      active,
    ]);
    expect(next.nextCursor).toBeNull();

    const selected = await listIncidentCenter(db, { domain, ...day });
    expect(selected.items.map((item) => item.id)).toEqual([external, active]);
    expect(selected.nextCursor).toBeNull();
    expect(selected.items[0]).toMatchObject({
      projectId: archived,
      projectName: "Arquivo",
      archived: true,
      runtime: 1,
      legacy: 0,
      firstReceivedAt: "2024-03-01T04:00:00.000Z",
      lastReceivedAt: "2024-03-01T04:00:00.000Z",
    });
    expect(selected.items[1]).toEqual({
      sessionMetrics: {
        coverage: "unavailable",
        unlinkedEvidence: 3,
        sessions: null,
        eligible: null,
        mitigated: null,
        mitigationRate: null,
      },
      id: active,
      projectId: project,
      projectName: "Principal",
      archived: false,
      hostname: domain,
      openedAt: "2024-02-29T00:00:00.000Z",
      closedAt: null,
      delivery: "Sem alerta",
      runtime: 2,
      legacy: 1,
      firstReceivedAt: "2024-03-01T01:00:00.000Z",
      lastReceivedAt: "2024-03-01T03:00:00.000Z",
    });
    const filters = { project, domain, status: "active" } as const;
    expect(await listIncidentCenter(db, filters)).toEqual({
      items: [selected.items[1]],
      nextCursor: null,
    });
    expect(
      await listIncidentCenter(db, { ...filters, project: archived, ...day }),
    ).toEqual({
      items: [selected.items[0]],
      nextCursor: null,
    });
    expect(
      await listIncidentCenter(db, {
        project,
        domain,
        ...day,
        status: "closed",
      }),
    ).toEqual({
      items: [],
      nextCursor: null,
    });
    const exact = await listIncidentCenter(db, {
      project,
      domain: "loja." + domain,
    });
    expect(exact.items.map((item) => item.id)).toEqual([subdomain]);
    expect(exact.items[0]).toMatchObject({
      runtime: 0,
      legacy: 0,
      firstReceivedAt: null,
      lastReceivedAt: null,
    });
  } finally {
    try {
      await db.query(
        "DELETE FROM observations WHERE installation_id IN ($1,$2,$3)",
        [first, second, third],
      );
      await db.query("DELETE FROM incidents WHERE project_id IN ($1,$2)", [
        project,
        archived,
      ]);
      await db.query("DELETE FROM installations WHERE project_id IN ($1,$2)", [
        project,
        archived,
      ]);
      await db.query("DELETE FROM projects WHERE id IN ($1,$2)", [
        project,
        archived,
      ]);
    } finally {
      await db.end();
    }
  }
});
