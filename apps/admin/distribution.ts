import type { Pool } from "pg";
import { labOrigin, validId, withProject } from "./origin-access.js";

export type Route = "alias" | "1.0.0" | "1.1.0";
export type Distribution = {
  bootstrap: Route;
  legacy: Route;
  revision: string;
};
export class DistributionConflictError extends Error {}

function isRoute(value: unknown): value is Route {
  return value === "alias" || value === "1.0.0" || value === "1.1.0";
}

function parseDistribution(input: unknown): Distribution {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new TypeError("Distribuição inválida");

  // Leia apenas dados próprios, sem executar getters nem converter valores.
  const fields = Object.getOwnPropertyDescriptors(input);
  const bootstrap: unknown = fields.bootstrap?.value;
  const legacy: unknown = fields.legacy?.value;
  const revision: unknown = fields.revision?.value;
  if (
    Reflect.ownKeys(fields).length !== 3 ||
    !isRoute(bootstrap) ||
    !isRoute(legacy) ||
    typeof revision !== "string" ||
    !validId(revision)
  )
    throw new TypeError("Distribuição inválida");
  return { bootstrap, legacy, revision };
}

const columns = `bootstrap_route AS bootstrap, legacy_route AS legacy,
                 distribution_revision AS revision`;

export async function getDistribution(
  db: Pool,
  projectId: string,
  installationId: string,
): Promise<Distribution | null> {
  if (!validId(projectId) || !validId(installationId)) return null;
  const { rows } = await db.query<Distribution & { original_origin: string }>(
    `SELECT p.original_origin, ${columns}
     FROM public.installations i JOIN public.projects p ON p.id = i.project_id
     WHERE i.project_id = $1 AND i.id = $2`,
    [projectId, installationId],
  );
  const row = rows[0];
  if (!row || !labOrigin(row.original_origin)) return null;
  const { bootstrap, legacy, revision } = row;
  return { bootstrap, legacy, revision };
}

export async function setDistribution(
  db: Pool,
  projectId: string,
  installationId: string,
  input: unknown,
): Promise<Distribution | null> {
  if (!validId(projectId) || !validId(installationId)) return null;
  const { bootstrap, legacy, revision } = parseDistribution(input);
  return withProject(db, projectId, async (client) => {
    const ids = [projectId, installationId];
    const current = await client.query(
      `SELECT 1 FROM public.installations
       WHERE project_id = $1 AND id = $2 FOR UPDATE`,
      ids,
    );
    if (!current.rowCount) return null;

    const { rows } = await client.query<Distribution>(
      `UPDATE public.installations
       SET bootstrap_route = $3, legacy_route = $4, distribution_revision = gen_random_uuid()
       WHERE project_id = $1 AND id = $2 AND distribution_revision = $5
       RETURNING ${columns}`,
      [...ids, bootstrap, legacy, revision],
    );
    if (!rows.length)
      throw new DistributionConflictError("Distribuição já alterada");
    return rows[0];
  });
}
