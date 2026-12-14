import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { overview } from "../apps/admin/overview.js";
import { parseObservation } from "../packages/contracts/index.js";

test("T5 • resumo conta evidências retidas sem vínculo ativo, sem inferir sessões ou mitigação", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    await db.query("BEGIN");
    await db.query("SET LOCAL TIME ZONE 'America/Sao_Paulo'");
    const project = randomUUID(),
      other = randomUUID();
    const domain = randomUUID() + ".test";
    await db.query(
      `INSERT INTO projects(id,original_origin) VALUES ($1,'https://a.test'),($2,'https://b.test')`,
      [project, other],
    );
    async function incident(projectId: string, hostname: string) {
      const installationId = randomUUID(),
        id = randomUUID();
      await db.query(
        "INSERT INTO installations(id,project_id) VALUES ($1,$2)",
        [installationId, projectId],
      );
      await db.query(
        `INSERT INTO incidents(id,project_id,hostname,opened_at) VALUES ($1,$2,$3,'2025-02-28T12:00:00Z')`,
        [id, projectId, hostname],
      );
      return async (
        source: "runtime" | "legacy",
        receivedAt: string,
        hash: string | null,
      ) => {
        if (hash)
          await db.query(
            `INSERT INTO active_session_links(project_id,installation_id,origin,lookup_hash,session_hash,expires_at)
           VALUES ($1,$2,$3,$4,$4,now()+interval '1 hour') ON CONFLICT DO NOTHING`,
            [projectId, installationId, "https://" + hostname, hash],
          );
        const eventId = randomUUID();
        const payload = parseObservation({
          schemaVersion: 1,
          eventId,
          installationId,
          source,
          artifactVersion: "1.1.0",
          context: "https",
          origin: "https://" + hostname,
          observedAt: "2025-02-28T23:59:59.000Z",
        });
        await db.query(
          `INSERT INTO observations(installation_id,source,event_id,payload,received_at,session_hash)
          VALUES ($1,$2,$3,$4,$5,$6)`,
          [installationId, source, eventId, payload, receivedAt, hash],
        );
        await db.query(
          `INSERT INTO incident_evidence(project_id,incident_id,installation_id,source,event_id)
          VALUES ($1,$2,$3,$4,$5)`,
          [projectId, id, installationId, source, eventId],
        );
        return async () => {
          const deleted = await db.query(
            "DELETE FROM observations WHERE installation_id=$1 AND source=$2 AND event_id=$3",
            [installationId, source, eventId],
          );
          expect(deleted.rowCount).toBe(1);
        };
      };
    }

    const add = await incident(project, domain);
    const day = { from: "2025-03-01", to: "2025-03-01" };
    const start = "2025-03-01T00:00:00Z";
    const hash = "a".repeat(64);
    const purgeLinked = await add("runtime", start, hash);
    await add("legacy", start, hash);
    const purgeUnlinked = await add(
      "legacy",
      "2025-03-01T23:59:59.999999Z",
      null,
    );
    await add("runtime", "2025-03-02T00:00:00Z", null);
    const sibling = await incident(project, "loja." + domain);
    await sibling("runtime", start, null);
    const outside = await incident(other, domain);
    await outside("legacy", start, null);

    async function check(
      id: string | null,
      period: typeof day,
      count: number,
      host?: string,
    ) {
      const result = await overview(db, id, period, host);
      expect(result?.sessionMetrics).toStrictEqual({
        coverage: count ? "partial" : "complete",
        unlinkedEvidence: count,
        sessions: 1,
        eligible: null,
        mitigated: null,
        mitigationRate: null,
      });
    }
    await check(project, day, 1, domain);
    await check(project, day, 2);
    await check(null, day, 2, domain);
    await check(project, { ...day, to: "2025-03-02" }, 2, domain);
    await purgeLinked();
    await check(project, day, 1, domain);
    await purgeUnlinked();
    await check(project, day, 0, domain);
    await check(project, { ...day, to: "2025-03-02" }, 1, domain);
    await check(null, day, 1, domain);
  } finally {
    try {
      await db.query("ROLLBACK");
    } finally {
      await db.end();
    }
  }
});
