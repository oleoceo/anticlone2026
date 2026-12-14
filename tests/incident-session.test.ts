import { listPages, setPagePaused } from "../apps/admin/pages.js";
import { it, expect } from "vitest";
import { Pool } from "pg";
import { lab } from "../apps/lab/index.js";
import { confirmedSession } from "./confirmed-session.js";
import { readIncidentSession } from "../apps/lab/incident-session.js";
import { closeResources } from "./close-resources.js";

it("T5 • consulta exige evidência retida da sessão na rota e não renova o vínculo", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const { scope, request, incident } = await confirmedSession(db, local);
    const { projectId, copy, original } = scope;
    const read = () => readIncidentSession(db, scope, request);
    const first = await read();
    expect(first).not.toBeNull();
    const target = (await listPages(db, projectId))!.find(
      (p) => p.path === "/vendas",
    )!;
    const stopped = await setPagePaused(db, projectId, target.id, {
      revision: target.revision,
      paused: true,
    });
    expect(await read()).toBeNull();
    await setPagePaused(db, projectId, target.id, {
      revision: stopped!.revision,
      paused: false,
    });
    expect((await read())?.expiresAtMs).toBe(first!.expiresAtMs);
    expect(Object.keys(first!).sort()).toEqual(["checkedAtMs", "expiresAtMs"]);
    expect(first!.expiresAtMs).toBeGreaterThan(first!.checkedAtMs);
    for (const patch of [
      { projectId: crypto.randomUUID() },
      { installationId: crypto.randomUUID() },
      { copy: original },
      { original: copy },
      { copy: "https://outside.test" },
    ]) {
      expect(
        await readIncidentSession(db, { ...scope, ...patch }, request),
      ).toBeNull();
    }
    for (const patch of [
      { sessionId: crypto.randomUUID() },
      { incidentId: crypto.randomUUID() },
      { path: "/" as const },
    ]) {
      expect(
        await readIncidentSession(db, scope, { ...request, ...patch }),
      ).toBeNull();
    }
    await db.query(
      "INSERT INTO authorized_paths(project_id,origin,path) VALUES ($1,$2,'/vendas')",
      [projectId, copy],
    );
    expect(await read()).toBeNull();
    await db.query("DELETE FROM authorized_paths WHERE project_id=$1", [
      projectId,
    ]);
    await db.query(
      "INSERT INTO authorized_origins(project_id,origin) VALUES ($1,$2)",
      [projectId, copy],
    );
    expect(await read()).toBeNull();
    await db.query("DELETE FROM authorized_origins WHERE project_id=$1", [
      projectId,
    ]);
    await db.query("UPDATE incidents SET closed_at=now() WHERE id=$1", [
      incident.id,
    ]);
    expect(await read()).toBeNull();
    await db.query("UPDATE incidents SET closed_at=NULL WHERE id=$1", [
      incident.id,
    ]);
    await db.query(
      "UPDATE pages SET archived=true WHERE project_id=$1 AND path='/vendas'",
      [projectId],
    );
    expect(await read()).toBeNull();
    await db.query(
      "UPDATE pages SET archived=false WHERE project_id=$1 AND path='/vendas'",
      [projectId],
    );
    expect((await read())?.expiresAtMs).toBe(first!.expiresAtMs);
    await db.query(
      "UPDATE active_session_links SET expires_at=statement_timestamp() WHERE project_id=$1",
      [projectId],
    );
    expect(await read()).toBeNull();
  } finally {
    await closeResources(cleanup);
  }
});
