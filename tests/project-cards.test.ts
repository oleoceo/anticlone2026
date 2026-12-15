import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test, vi } from "vitest";
import type { ListedProject } from "../apps/admin/projects.js";
import { startAdmin } from "../apps/admin/server.js";
import { linkedSessionMetrics } from "../packages/analytics/session-metrics.js";
import { closeResources } from "./close-resources.js";

test("B6 • GET /projects conta incidentes ativos e sessões vigentes por projeto em uma consulta", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const { app, url, key } = await startAdmin(db, async () => ({}));
    cleanup.unshift(() => app.close());
    const host = new URL(url).host;
    expect(
      (await app.inject({ url: "/projects", headers: { host } })).statusCode,
    ).toBe(401);
    const login = await app.inject({
      method: "POST",
      url: "/session",
      headers: { host, origin: url },
      payload: { key },
    });
    expect(login.statusCode).toBe(204);
    const cookie = String(login.headers["set-cookie"]).split(";")[0];

    await db.query("BEGIN");
    cleanup.unshift(() => db.query("ROLLBACK"));
    const project = randomUUID(),
      archive = randomUUID(),
      empty = randomUUID();
    const a = randomUUID(),
      b = randomUUID(),
      foreign = randomUUID();
    const active = randomUUID(),
      closed = randomUUID(),
      outside = randomUUID();
    const hash = randomBytes(32).toString("hex"),
      distinct = randomBytes(32).toString("hex");
    const origin = "http://127.0.0.1:5211",
      alternate = "http://127.0.0.1:5212";
    await db.query(
      `INSERT INTO projects(id,name,original_origin,archived) VALUES
      ($1,'Mesmo nome','http://127.0.0.1:5201',false),
      ($2,'Mesmo nome','http://127.0.0.1:5202',true),
      ($3,'Mesmo nome','http://127.0.0.1:5203',false)`,
      [project, archive, empty],
    );
    await db.query(
      "INSERT INTO installations(id,project_id) VALUES ($1,$4),($2,$4),($3,$5)",
      [a, b, foreign, project, archive],
    );
    await db.query(
      `INSERT INTO incidents(id,project_id,hostname,opened_at,closed_at) VALUES
      ($1,$4,'127.0.0.1',now()-interval '1 hour',NULL),
      ($2,$4,'127.0.0.1',now()-interval '3 hours',now()-interval '2 hours'),
      ($3,$5,'127.0.0.1',now()-interval '1 hour',NULL),
      (gen_random_uuid(),$4,'sem-evidencia.test',now(),NULL),
      (gen_random_uuid(),$4,'futuro.test',now()+interval '1 day',NULL)`,
      [active, closed, outside, project, archive],
    );

    async function link(
      installation: string,
      sourceOrigin: string,
      session = hash,
    ) {
      await db.query(
        `INSERT INTO active_session_links(project_id,installation_id,origin,lookup_hash,session_hash,expires_at)
        VALUES ($1,$2,$3,$4,$5,now()+interval '1 hour')`,
        [
          installation === foreign ? archive : project,
          installation,
          sourceOrigin,
          randomBytes(32).toString("hex"),
          session,
        ],
      );
    }
    async function evidence(
      incident: string,
      installation: string,
      sourceOrigin: string,
      session: string | null,
      source = "runtime",
    ) {
      await db.query(
        `WITH inserted AS (
        INSERT INTO observations(installation_id,source,event_id,payload,received_at,session_hash)
        SELECT $1,$2,gen_random_uuid(),jsonb_build_object('context','http','origin',$3::text),
          opened_at+interval '1 minute',$4 FROM incidents WHERE id=$5
        RETURNING installation_id,source,event_id)
        INSERT INTO incident_evidence(project_id,incident_id,installation_id,source,event_id)
        SELECT $6,$5,installation_id,source,event_id FROM inserted`,
        [
          installation,
          source,
          sourceOrigin,
          session,
          incident,
          incident === outside ? archive : project,
        ],
      );
    }
    await link(a, origin);
    await link(a, alternate);
    await link(b, origin);
    await link(foreign, origin);
    await link(b, alternate); // Vínculo sem evidência de incidente.
    await evidence(active, a, origin, hash);
    await evidence(active, a, origin, hash, "legacy");
    await evidence(closed, a, origin, hash);
    await evidence(closed, a, alternate, hash);
    await evidence(active, b, origin, hash);
    await evidence(outside, foreign, origin, hash);

    async function check(unlinked: number, sessions: number) {
      const query = vi.spyOn(db, "query");
      const response = await app.inject({
        url: "/projects",
        headers: { host, cookie },
      });
      const calls = query.mock.calls.length;
      query.mockRestore();
      expect(response.statusCode).toBe(200);
      expect(calls).toBe(1);
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.body).not.toContain(hash);
      const rows = response.json<ListedProject[]>();
      const card = (id: string) => rows.find((row) => row.id === id);
      expect(card(project)).toEqual({
        id: project,
        name: "Mesmo nome",
        originalOrigin: "http://127.0.0.1:5201",
        archived: false,
        alertsPaused: false,
        coverage: "partial",
        activeIncidents: 2,
        sessionMetrics: linkedSessionMetrics(unlinked, sessions),
      });
      expect(card(archive)).toMatchObject({
        archived: true,
        activeIncidents: 1,
        sessionMetrics: linkedSessionMetrics(0, 1),
      });
      expect(card(empty)).toMatchObject({
        coverage: "none",
        activeIncidents: 0,
        sessionMetrics: linkedSessionMetrics(0, 0),
      });
    }
    await check(0, 3);
    await evidence(active, a, origin, null);
    await evidence(active, a, origin, distinct);
    await check(2, 3);
    await link(a, origin, distinct);
    await check(1, 4);
    await db.query(
      "UPDATE active_session_links SET expires_at=now() WHERE installation_id=$1 AND origin=$2 AND session_hash=$3",
      [a, origin, hash],
    );
    await check(4, 3);
    await db.query(
      "UPDATE active_session_links SET expires_at=now() WHERE project_id=$1",
      [project],
    );
    await check(7, 0);
    await db.query("DELETE FROM active_session_links WHERE project_id=$1", [
      project,
    ]);
    await check(7, 0);
  } finally {
    await closeResources(cleanup);
  }
});
