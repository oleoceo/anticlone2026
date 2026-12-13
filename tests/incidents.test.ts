import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { incidentDetails, listIncidents } from "../apps/admin/incidents.js";
import { createPage } from "../apps/admin/pages.js";

test("T4 • incidentes privados, limites, entrega e expurgo", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const project = randomUUID();
  const other = randomUUID();
  const installation = randomUUID();
  const id = randomUUID();
  try {
    expect(await listIncidents(db, "x' OR true --")).toBeNull();
    expect(await listIncidents(db, project)).toBeNull();
    await db.query(
      "INSERT INTO projects (id,original_origin) VALUES ($1,$3),($2,$3)",
      [project, other, "http://127.0.0.1:5010"],
    );
    await db.query("INSERT INTO installations VALUES ($1,$2)", [
      installation,
      project,
    ]);
    await db.query(
      `INSERT INTO incidents (project_id,hostname,opened_at,closed_at)
       SELECT $1,'127.0.0.1',timestamp '2025-01-01' + n * interval '1 day','2025-03-01'
       FROM generate_series(1,50) n`,
      [project],
    );
    await db.query(
      `INSERT INTO incidents (id,project_id,hostname,opened_at)
       VALUES ($1,$2,'127.0.0.1','2026-01-01T00:00:00Z')`,
      [id, project],
    );
    expect(await listIncidents(db, other)).toEqual([]);
    expect(await incidentDetails(db, other, id)).toBeNull();
    expect(await incidentDetails(db, project, "invalid")).toBeNull();
    expect(await incidentDetails(db, project, randomUUID())).toBeNull();
    expect((await incidentDetails(db, project, id))?.delivery).toBe(
      "Sem alerta",
    );
    await db.query(
      "INSERT INTO outbox (incident_id,type) VALUES ($1,'initial'),($1,'extra')",
      [id],
    );
    expect((await incidentDetails(db, project, id))?.delivery).toBe("Na fila");
    await db.query(
      "UPDATE outbox SET attempted_at=now() WHERE incident_id=$1",
      [id],
    );
    const observedAt = "2026-01-01T00:00:00Z";
    await db.query(
      `WITH inserted AS (
         INSERT INTO observations (installation_id,source,event_id,payload,received_at)
         SELECT $1, CASE WHEN n%2=0 THEN 'runtime' ELSE 'legacy' END, gen_random_uuid(),
           jsonb_strip_nulls(jsonb_build_object('context','http','private','secret',
             'artifactVersion',CASE WHEN n BETWEEN 48 AND 50 THEN '1.1.0' ELSE '1.2.3' END,
             'pagePath',CASE WHEN n<>48 THEN '/vendas' END,
             'origin',CASE WHEN n=50 THEN 'http://127.0.0.1:5050/?secret' ELSE 'http://127.0.0.1:5050' END,
             'observedAt',CASE WHEN n=51 THEN $4::text END)),
           timestamptz '2026-01-01 02:00:00+02' + n * interval '1 second'
         FROM generate_series(1,51) n RETURNING installation_id,source,event_id
       )
       INSERT INTO incident_evidence SELECT $2,$3,inserted.* FROM inserted`,
      [installation, project, id, observedAt],
    );
    const list = await listIncidents(db, project);
    expect(list).toHaveLength(50);
    expect(list?.[0]).toEqual({
      id,
      hostname: "127.0.0.1",
      openedAt: "2026-01-01T00:00:00.000Z",
      closedAt: null,
      runtime: 25,
      legacy: 26,
      delivery: "Sem confirmação",
    });
    const detail = await incidentDetails(db, project, id);
    expect(detail?.evidence).toHaveLength(50);
    expect(detail?.evidence[0]).toEqual({
      source: "legacy",
      artifactVersion: "1.2.3",
      origin: "http://127.0.0.1:5050",
      pagePath: null,
      catalogPage: null,
      observedAt,
      receivedAt: "2026-01-01T00:00:51.000Z",
    });
    expect(detail?.evidence[1]).toMatchObject({
      origin: null,
      observedAt: null,
    });
    expect(detail?.evidence[49].receivedAt).toBe("2026-01-01T00:00:02.000Z");
    expect(JSON.stringify(detail)).not.toContain("secret");
    expect(detail?.evidence[2]).toMatchObject({
      pagePath: "/vendas",
      catalogPage: null,
    });

    const evidence = async () =>
      (await incidentDetails(db, project, id))?.evidence;
    expect(await createPage(db, other, { path: "/vendas" })).not.toBeNull();
    await createPage(db, project, { path: "/vendas/" });
    expect((await evidence())?.[2].catalogPage).toBeNull();

    const page = await createPage(db, project, { path: "/vendas" });
    expect(page).not.toBeNull();
    const manual = await evidence();
    expect(manual?.[2].catalogPage).toEqual({ id: page?.id, served: false });
    expect(manual?.[0].catalogPage).toBeNull();
    expect(manual?.[1]).toMatchObject({
      origin: null,
      pagePath: null,
      catalogPage: null,
    });
    expect(manual?.[3]).toMatchObject({ pagePath: null, catalogPage: null });

    await db.query(
      "UPDATE pages SET first_served_at=now(), last_served_at=now() WHERE id=$1",
      [page?.id],
    );
    const served = { id: page?.id, served: true };
    expect((await evidence())?.[2].catalogPage).toEqual(served);
    await db.query("UPDATE projects SET archived=true WHERE id=$1", [project]);
    expect((await evidence())?.[2].catalogPage).toEqual(served);

    await db.query(
      "UPDATE outbox SET sent_at=now() WHERE incident_id=$1 AND type='initial'",
      [id],
    );
    await db.query("DELETE FROM observations WHERE installation_id=$1", [
      installation,
    ]);
    const retained = {
      ...list?.[0],
      runtime: 0,
      legacy: 0,
      delivery: "Entregue localmente",
    };
    expect((await listIncidents(db, project))?.[0]).toEqual(retained);
    expect(await incidentDetails(db, project, id)).toEqual({
      ...retained,
      evidence: [],
    });
  } finally {
    await db.end();
  }
});
