import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { listInstallationContexts } from "../apps/admin/installation-contexts.js";
import type { Observation } from "../packages/contracts/index.js";

test("T4 • contextos retidos por fonte e estado da origem, isolamento, arquivo e expurgo", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const project = randomUUID();
  const other = randomUUID();
  const installation = randomUUID();
  const sibling = randomUUID();
  const foreign = randomUUID();
  const early = "2026-01-01T23:59:59.123Z";
  const late = "2026-01-02T00:00:00.456Z";
  const origin = "http://127.0.0.1:5010";
  const list = () => listInstallationContexts(db, project, installation);

  async function record(
    source: Observation["source"],
    context: Observation["context"],
    value?: string | null,
    receivedAt = early,
    installationId: string = installation,
  ) {
    const payload: Observation = {
      schemaVersion: 1,
      installationId,
      eventId: randomUUID(),
      artifactVersion: "1.1.0",
      source,
      context,
      observedAt: "2025-12-30T00:00:00.000Z",
      ...(value === undefined ? {} : { origin: value }),
    };
    await db.query(
      `INSERT INTO observations(installation_id,source,event_id,payload,received_at)
       VALUES ($1,$2,$3,$4,$5)`,
      [installationId, source, payload.eventId, payload, receivedAt],
    );
  }

  try {
    await db.query("BEGIN");
    await db.query("SET LOCAL TIME ZONE 'America/Sao_Paulo'");
    await db.query(
      "INSERT INTO projects(id,original_origin) VALUES ($1,$3),($2,$3)",
      [project, other, origin],
    );
    expect(await list()).toBeNull();
    await db.query(
      "INSERT INTO installations(id,project_id) VALUES ($1,$4),($2,$4),($3,$5)",
      [installation, sibling, foreign, project, other],
    );
    await record("runtime", "http", origin, late, sibling);
    await record("runtime", "http", origin, late, foreign);
    expect(await list()).toStrictEqual([]);
    expect(await listInstallationContexts(db, project, foreign)).toBeNull();

    await record("runtime", "unknown");
    await record("runtime", "srcdoc", null);
    await record("runtime", "https", "https://example.test");
    await record("runtime", "http", origin, late);
    await record("runtime", "http", "http://127.0.0.1:5020");
    await record("runtime", "http", null);
    await record("runtime", "http", "");
    await record("runtime", "http");
    await record("runtime", "file");
    await record("legacy", "http", origin);

    const group = (
      source: Observation["source"],
      context: Observation["context"],
      originState: string,
      count = 1,
      lastReceivedAt = early,
    ) => ({ source, context, originState, count, lastReceivedAt });
    const expected = [
      group("legacy", "http", "present"),
      group("runtime", "file", "absent"),
      group("runtime", "http", "absent"),
      group("runtime", "http", "empty"),
      group("runtime", "http", "null"),
      group("runtime", "http", "present", 2, late),
      group("runtime", "https", "present"),
      group("runtime", "srcdoc", "null"),
      group("runtime", "unknown", "absent"),
    ];
    expect(await list()).toStrictEqual(expected);
    await db.query("UPDATE projects SET archived=true WHERE id=$1", [project]);
    expect(await list()).toStrictEqual(expected);

    await db.query(
      "DELETE FROM observations WHERE installation_id=$1 AND received_at < $2",
      [installation, late],
    );
    expect(await list()).toStrictEqual([
      group("runtime", "http", "present", 1, late),
    ]);
    await db.query("DELETE FROM observations WHERE installation_id=$1", [
      installation,
    ]);
    expect(await list()).toStrictEqual([]);
    // Um registro antigo fora do contrato não deve devolver texto livre.
    await db.query(
      `INSERT INTO observations(installation_id, source, event_id, payload, received_at)
       VALUES ($1,'legacy',gen_random_uuid(),'{"context":"nao-expor","origin":"https://example.test"}',$2)`,
      [installation, early],
    );
    expect(await list()).toStrictEqual([group("legacy", "unknown", "present")]);
  } finally {
    await db.query("ROLLBACK");
    await db.end();
  }
});
