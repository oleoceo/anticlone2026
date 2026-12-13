import { Pool } from "pg";
import { expect, test } from "vitest";
import { versionReport } from "../apps/admin/version-report.js";
import { version } from "../apps/lab/endpoints.js";

test("T4 • versões por instalação e fonte, revisão, expurgo e arquivo", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const project = crypto.randomUUID();
  const other = crypto.randomUUID();
  const id = crypto.randomUUID();
  const sibling = crypto.randomUUID();
  const foreign = crypto.randomUUID();
  const revision = crypto.randomUUID();
  const report = () => versionReport(db, project, id);
  const unknown = {
    expected: version,
    received: null,
    receivedAt: null,
    state: "unknown",
  };
  const visit = async (
    installation: string,
    source: "runtime" | "legacy",
    artifactVersion: unknown,
    hour: number,
    event: number,
  ) => {
    await db.query(
      `INSERT INTO observations (installation_id, source, event_id, payload, received_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        installation,
        source,
        `00000000-0000-4000-8000-00000000000${event}`,
        { artifactVersion, extra: "privado" },
        `2026-01-01T0${hour}:00:00.123-03:00`,
      ],
    );
  };
  try {
    await db.query("BEGIN");
    await db.query("SET LOCAL TIME ZONE 'America/Sao_Paulo'");
    await db.query(
      `INSERT INTO projects (id, original_origin)
       VALUES ($1, 'http://127.0.0.1:4330'), ($2, 'https://a.test')`,
      [project, other],
    );
    await db.query(
      `INSERT INTO installations (id, project_id, distribution_revision)
       VALUES ($1,$4,$6), ($2,$4,DEFAULT), ($3,$5,DEFAULT)`,
      [id, sibling, foreign, project, other, revision],
    );
    expect(await versionReport(db, "invalid", id)).toBeNull();
    expect(await versionReport(db, project, "invalid")).toBeNull();
    expect(await versionReport(db, project, crypto.randomUUID())).toBeNull();
    expect(await versionReport(db, project, foreign)).toBeNull();
    expect(await versionReport(db, other, foreign)).toBeNull();
    await visit(sibling, "runtime", version, 8, 1);
    await visit(foreign, "legacy", version, 9, 1);
    expect(await report()).toEqual({
      revision,
      runtime: unknown,
      legacy: unknown,
    });

    await visit(id, "runtime", version, 1, 2);
    await visit(id, "runtime", "1.0.0", 1, 1);
    await visit(id, "legacy", "1.0.0", 2, 3);
    const runtime = {
      expected: version,
      received: version,
      receivedAt: "2026-01-01T04:00:00.123Z",
      state: "match",
    };
    const legacy = {
      expected: version,
      received: "1.0.0",
      receivedAt: "2026-01-01T05:00:00.123Z",
      state: "different",
    };
    expect(await report()).toEqual({ revision, runtime, legacy });

    const next = crypto.randomUUID();
    await db.query(
      `UPDATE installations SET bootstrap_route='1.0.0', distribution_revision=$2
       WHERE id=$1`,
      [id, next],
    );
    expect(await report()).toEqual({
      revision: next,
      runtime: { ...runtime, expected: "1.0.0", state: "different" },
      legacy,
    });
    await visit(id, "runtime", "1.0.0", 3, 0);
    const fixed = {
      expected: "1.0.0",
      received: "1.0.0",
      receivedAt: "2026-01-01T06:00:00.123Z",
      state: "match",
    };
    expect(await report()).toEqual({ revision: next, runtime: fixed, legacy });

    await visit(id, "legacy", "1.0.0-01+privado", 4, 4);
    expect(await report()).toEqual({
      revision: next,
      runtime: fixed,
      legacy: { ...unknown, receivedAt: "2026-01-01T07:00:00.123Z" },
    });
    await visit(id, "legacy", "1.0.0+privado", 4, 5);
    expect((await report())?.legacy.received).toBeNull();
    const archivedRevision = crypto.randomUUID();
    await db.query(
      `UPDATE installations SET bootstrap_route='alias', legacy_route='1.0.0',
       distribution_revision=$2 WHERE id=$1`,
      [id, archivedRevision],
    );
    await db.query("UPDATE projects SET archived=true WHERE id=$1", [project]);
    expect(await report()).toEqual({
      revision: archivedRevision,
      runtime: { ...fixed, expected: version, state: "different" },
      legacy: {
        ...unknown,
        expected: "1.0.0",
        receivedAt: "2026-01-01T07:00:00.123Z",
      },
    });
    await db.query("DELETE FROM observations WHERE installation_id=$1", [id]);
    expect(await report()).toEqual({
      revision: archivedRevision,
      runtime: unknown,
      legacy: { ...unknown, expected: "1.0.0" },
    });
  } finally {
    await db.query("ROLLBACK");
    await db.end();
  }
});
