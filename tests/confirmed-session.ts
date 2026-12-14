import { expect } from "vitest";
import type { Pool } from "pg";
import type { lab } from "../apps/lab/index.js";
import { processOne } from "../apps/worker/index.js";
export async function confirmedSession(
  db: Pool,
  local: Awaited<ReturnType<typeof lab>>,
) {
  const [original, copy] = local.urls;
  const projectId = local.project,
    installationId = local.id;
  const scope = { projectId, installationId, original, copy };
  const sessionId = crypto.randomUUID();
  const catalog = await fetch(original + "/vendas?mode=manual");
  await catalog.text();
  expect(catalog.status).toBe(200);
  await expect
    .poll(
      async () =>
        (
          await db.query(
            "SELECT id FROM pages WHERE project_id=$1 AND path=$2",
            [projectId, "/vendas"],
          )
        ).rowCount,
    )
    .toBe(1);
  const page = await fetch(copy + "/vendas?mode=manual");
  await page.text();
  expect(page.status).toBe(200);
  const response = await fetch(local.endpoint, {
    method: "POST",
    headers: { origin: copy, "Content-Type": "application/json" },
    body: JSON.stringify({
      schemaVersion: 1,
      installationId,
      sessionId,
      eventId: crypto.randomUUID(),
      source: "runtime",
      artifactVersion: "1.1.0",
      origin: copy,
      context: "http",
      pagePath: "/vendas",
    }),
  });
  expect(response.status).toBe(202);
  expect(await processOne(db, installationId, copy)).toBe(true);
  const {
    rows: [incident],
  } = await db.query("SELECT id FROM incidents WHERE project_id=$1", [
    projectId,
  ]);
  const request = {
    incidentId: incident.id,
    sessionId,
    path: "/vendas" as const,
  };
  return { scope, request, incident };
}
