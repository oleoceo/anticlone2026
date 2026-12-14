import { cleanupExpiredSessionLinks } from "../apps/public/session-links.js";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { overview } from "../apps/admin/overview.js";
import { parseObservation } from "../packages/contracts/index.js";

test("T5 • resumo deduplica sessões pelo escopo ativo e reconhece expiração antes da limpeza", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    // Os vínculos vencem sem remoção das linhas da tabela.
    await db.query("BEGIN");
    await db.query("SET LOCAL TIME ZONE 'America/Sao_Paulo'");
    const domain = randomUUID() + ".test";
    const origin = "http://" + domain + ":4101",
      alternate = "http://" + domain + ":4102";
    const hash = "a".repeat(64),
      distinct = "b".repeat(64);
    const day = { from: "2025-03-01", to: "2025-03-01" };
    const start = "2025-03-01T00:00:00Z";
    async function fixture() {
      const project = randomUUID(),
        incident = randomUUID();
      await db.query(
        "INSERT INTO projects(id,original_origin) VALUES ($1,$2)",
        [project, "https://" + domain],
      );
      await db.query(
        "INSERT INTO incidents(id,project_id,hostname,opened_at) VALUES ($1,$2,$3,'2025-02-28T23:00:00Z')",
        [incident, project, domain],
      );
      return async () => {
        const installationId = randomUUID();
        await db.query(
          "INSERT INTO installations(id,project_id) VALUES ($1,$2)",
          [installationId, project],
        );
        async function link(url = origin, key = hash) {
          await db.query(
            `INSERT INTO active_session_links(project_id,installation_id,origin,lookup_hash,session_hash,expires_at)
            VALUES ($1,$2,$3,$4,$5,now()+interval '1 hour')`,
            [
              project,
              installationId,
              url,
              key === hash ? "c".repeat(64) : "d".repeat(64),
              key,
            ],
          );
        }
        async function add(
          source: "runtime" | "legacy",
          url = origin,
          key: string | null = hash,
          received = start,
        ) {
          const eventId = randomUUID();
          const payload = parseObservation({
            schemaVersion: 1,
            eventId,
            installationId,
            source,
            artifactVersion: "1.1.0",
            context: "http",
            origin: url,
            observedAt: "2025-02-28T23:59:00.000Z",
          });
          await db.query(
            `INSERT INTO observations(installation_id,source,event_id,payload,received_at,session_hash)
          VALUES ($1,$2,$3,$4,$5,$6)`,
            [installationId, source, eventId, payload, received, key],
          );
          await db.query(
            `INSERT INTO incident_evidence(project_id,incident_id,installation_id,source,event_id)
          VALUES ($1,$2,$3,$4,$5)`,
            [project, incident, installationId, source, eventId],
          );
        }
        return { project, link, add };
      };
    }
    const install = await fixture();
    const primary = await install(),
      sibling = await install();
    const foreign = await (await fixture())();
    async function check(
      project: string | null,
      sessions: number | null,
      unlinkedEvidence: number,
      host = domain,
    ) {
      expect(
        (await overview(db, project, day, host))?.sessionMetrics,
      ).toStrictEqual({
        coverage:
          sessions === null
            ? "unavailable"
            : unlinkedEvidence
              ? "partial"
              : "complete",
        sessions,
        unlinkedEvidence,
        eligible: null,
        mitigated: null,
        mitigationRate: null,
      });
    }
    const { project } = primary;
    await primary.add("runtime");
    await primary.add("legacy");
    await primary.add("runtime", origin, hash, "2025-03-01T23:59:59.999999Z");
    await primary.add("legacy", origin, null, "2025-02-28T23:59:59.999999Z");
    await primary.add("runtime", origin, null, "2025-03-02T00:00:00Z");
    await foreign.link();
    await foreign.add("legacy");
    await sibling.link();
    await check(project, null, 3);
    await primary.link();
    await check(project, 1, 0);
    await check(project, null, 0, "loja." + domain);
    await check(null, 2, 0);

    await sibling.add("runtime");
    await primary.add("legacy", alternate);
    await primary.add("runtime", origin, distinct);
    await check(project, 2, 2);
    await primary.link(alternate);
    await check(project, 3, 1);
    await primary.link(origin, distinct);
    await check(project, 4, 0);
    await primary.add("legacy", origin, null);
    await check(project, 4, 1);

    await db.query("SAVEPOINT one_origin");
    await db.query(
      "UPDATE active_session_links SET expires_at=now() WHERE project_id=$1 AND origin=$2",
      [project, alternate],
    );
    await check(project, 3, 2);
    await cleanupExpiredSessionLinks(db);
    await cleanupExpiredSessionLinks(db);
    await check(project, 3, 2);
    await check(foreign.project, 1, 0);
    expect(
      (
        await db.query(
          `SELECT session_hash FROM observations WHERE payload->>'origin'=$1`,
          [alternate],
        )
      ).rows,
    ).toEqual([{ session_hash: null }]);
    expect(
      (
        await db.query(
          "SELECT origin FROM active_session_links WHERE project_id=$1 AND session_hash=$2",
          [project, hash],
        )
      ).rows,
    ).toEqual([{ origin }, { origin }]);
    await db.query("ROLLBACK TO SAVEPOINT one_origin");

    const expired = await db.query(
      `UPDATE active_session_links SET expires_at =
      CASE WHEN session_hash=$2 THEN now() ELSE now()-interval '1 microsecond' END
      WHERE project_id=$1`,
      [project, hash],
    );
    expect(expired.rowCount).toBe(4);
    await check(project, null, 7);
    await check(foreign.project, 1, 0);
    await check(null, 1, 7);
  } finally {
    try {
      await db.query("ROLLBACK");
    } finally {
      await db.end();
    }
  }
});
