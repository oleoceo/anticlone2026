import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { listIncidentCenter } from "../apps/admin/incident-center.js";
import { listIncidents } from "../apps/admin/incidents.js";
import { cleanupExpiredSessionLinks } from "../apps/public/session-links.js";

type Traffic = "paid" | "organic" | "referral" | "unknown" | "unavailable";

test("T5 • tráfego retido por ocorrência, sem multiplicar fontes, ações ou páginas da central", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const hash = randomBytes(32).toString("hex");
  const origin = "http://127.0.0.1:5411";

  async function fixture(size: number) {
    const project = randomUUID(),
      installation = randomUUID(),
      page = randomUUID();
    const ids = Array.from({ length: size }, () => randomUUID());
    await db.query(
      "INSERT INTO projects(id,original_origin) VALUES ($1,'http://127.0.0.1:5410')",
      [project],
    );
    await db.query("INSERT INTO installations(id,project_id) VALUES ($1,$2)", [
      installation,
      project,
    ]);
    await db.query(
      "INSERT INTO pages(id,project_id,path) VALUES ($1,$2,'/vendas')",
      [page, project],
    );
    await db.query(
      `INSERT INTO active_session_links(project_id,installation_id,origin,lookup_hash,session_hash,expires_at)
      VALUES ($1,$2,$3,$4,$5,now()+interval '2 hours')`,
      [project, installation, origin, randomBytes(32).toString("hex"), hash],
    );
    // Mesmo vínculo em ocorrências sucessivas, com um minuto de intervalo entre elas.
    await db.query(
      `INSERT INTO incidents(id,project_id,hostname,opened_at,closed_at)
      SELECT id,$1,'127.0.0.1',now()-n*interval '2 minutes',now()-n*interval '2 minutes'+interval '1 minute'
      FROM unnest($2::uuid[]) WITH ORDINALITY batch(id,n)`,
      [project, ids],
    );
    await db.query(
      `WITH inserted AS (
      INSERT INTO observations(installation_id,source,event_id,payload,received_at,session_hash)
      SELECT $2,src,i.id,jsonb_build_object('origin',$3::text,'context','http','pagePath','/vendas'),
             i.opened_at+interval '1 second',$4
      FROM incidents i CROSS JOIN (VALUES ('runtime'),('legacy')) sources(src)
      WHERE i.project_id=$1 RETURNING installation_id,source,event_id)
      INSERT INTO incident_evidence(project_id,incident_id,installation_id,source,event_id,
        page_id,page_checked_at,page_served,page_archived)
      SELECT $1,event_id,installation_id,source,event_id,$5,now(),true,false FROM inserted`,
      [project, installation, origin, hash, page],
    );
    async function evaluate(
      targets: string[],
      traffic: Traffic,
      offset = "2 seconds",
    ) {
      await db.query(
        `INSERT INTO execution_attempts(attempt_id,project_id,installation_id,origin,session_hash,
        page_id,path,original,action,category,cta,destination,page_revision,cta_revision,
        policy_revision,percentage_revision,eligible,selected,percentage,evaluated_at,expires_at)
        SELECT gen_random_uuid(),p.id,s.installation_id,s.origin,s.session_hash,g.id,g.path,p.original_origin,
          f.action,$3,f.cta,coalesce(f.cta,'/'),g.revision,
          CASE WHEN f.cta IS NOT NULL THEN gen_random_uuid() END,p.policy_revision,p.percentage_revision,
          false,false,CASE WHEN $3='unavailable' THEN NULL ELSE 0 END,i.opened_at+$4::interval,s.expires_at
        FROM projects p JOIN pages g ON g.project_id=p.id
        JOIN active_session_links s ON s.project_id=p.id JOIN incidents i ON i.project_id=p.id
        CROSS JOIN (VALUES ('page',NULL),('conversion','/checkout'),('conversion','/checkout/premium')) f(action,cta)
        WHERE p.id=$1 AND i.id=ANY($2::uuid[])`,
        [project, targets, traffic, offset],
      );
    }
    async function check(traffic: Traffic | undefined, expected: string[]) {
      const filters = traffic ? { traffic } : {};
      const list = await listIncidents(db, project, filters);
      expect(list?.map((i) => i.id)).toEqual(expected.slice(0, 50));
      const first = await listIncidentCenter(db, { project, ...filters });
      expect(first.items.map((i) => i.id)).toEqual(expected.slice(0, 50));
      for (const item of first.items) {
        expect(item).toMatchObject({
          projectId: project,
          runtime: 1,
          legacy: 1,
        });
      }
      if (expected.length <= 50) expect(first.nextCursor).toBeNull();
      else {
        if (!first.nextCursor) throw Error("Faltou continuação");
        const next = await listIncidentCenter(db, {
          project,
          ...filters,
          cursor: first.nextCursor,
        });
        expect(next.items.map((i) => i.id)).toEqual(expected.slice(50, 100));
        if (expected.length <= 100) expect(next.nextCursor).toBeNull();
      }
    }
    return { project, installation, ids, evaluate, check };
  }
  try {
    await db.query("BEGIN");
    await db.query("SET LOCAL TIME ZONE 'America/Sao_Paulo'");
    const a = await fixture(102),
      b = await fixture(1);
    const paid = a.ids.slice(51);
    await a.evaluate(paid, "paid", "59.999999 seconds");
    await b.evaluate(b.ids, "organic");
    await a.check(undefined, a.ids);
    await a.check("paid", paid);
    await b.check("paid", []);
    await a.check("organic", []);
    await b.check("organic", b.ids);

    // Mesmo hash e caminho. Fora da janela, até por um microssegundo, não há associação.
    const [first, second, third, fourth] = a.ids;
    await a.evaluate([first], "organic", "-1 microsecond");
    await a.evaluate([second], "organic", "1 minute");
    await a.evaluate([third], "organic", "0.999999 seconds");
    await a.check("organic", []);
    await a.evaluate([first], "unknown");
    await a.evaluate([second], "unavailable");
    await a.evaluate([third], "referral");
    await a.evaluate([fourth], "organic");
    await a.check("unknown", [first]);
    await a.check("unavailable", [second]);
    await a.check("referral", [third]);
    await a.check("organic", [fourth]);

    // Desacoplar uma dimensão por vez, mantendo as decisões intactas.
    for (const patch of [
      { origin: "http://127.0.0.1:5412" },
      { pagePath: "/" },
    ]) {
      await db.query("SAVEPOINT scope");
      await db.query(
        "UPDATE observations SET payload=payload || $2::jsonb WHERE installation_id=$1",
        [a.installation, patch],
      );
      await a.check("paid", []);
      await db.query("ROLLBACK TO scope");
    }
    const sibling = randomUUID();
    await db.query("INSERT INTO installations(id,project_id) VALUES ($1,$2)", [
      sibling,
      a.project,
    ]);
    for (const [installation, key] of [
      [sibling, hash],
      [a.installation, randomBytes(32).toString("hex")],
    ]) {
      await db.query("SAVEPOINT scope");
      await db.query(
        `INSERT INTO active_session_links(project_id,installation_id,origin,lookup_hash,session_hash,expires_at)
        VALUES ($1,$2,$3,$4,$5,now()+interval '2 hours')`,
        [a.project, installation, origin, randomBytes(32).toString("hex"), key],
      );
      await db.query(
        "UPDATE execution_attempts SET installation_id=$2,session_hash=$3 WHERE project_id=$1",
        [a.project, installation, key],
      );
      await a.check("paid", []);
      await db.query("ROLLBACK TO scope");
    }
    await a.check("paid", paid);
    await db.query(
      "UPDATE execution_attempts SET expires_at=now() WHERE project_id=$1 AND category='paid'",
      [a.project],
    );
    await a.check("paid", []);
    await a.check("unknown", [first]);
    await db.query(
      "UPDATE active_session_links SET expires_at=now() WHERE project_id=$1",
      [a.project],
    );
    for (const cleaned of [false, true]) {
      if (cleaned) await cleanupExpiredSessionLinks(db);
      await a.check("unknown", []);
      await a.check("unavailable", []);
      await a.check("paid", []);
      await a.check(undefined, a.ids);
      await b.check("organic", b.ids);
    }
  } finally {
    try {
      await db.query("ROLLBACK");
    } finally {
      await db.end();
    }
  }
});
