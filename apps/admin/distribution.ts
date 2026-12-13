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

type Routes = Pick<Distribution, "bootstrap" | "legacy">;
export type DistributionChange = {
  revision: string;
  changedAt: string;
  previous: Routes;
  current: Routes;
};

export async function listDistributionHistory(
  db: Pool,
  projectId: string,
  installationId: string,
): Promise<DistributionChange[] | null> {
  if (!validId(projectId) || !validId(installationId)) return null;
  const { rows } = await db.query<{
    original_origin: string;
    revision: string | null;
    changed_at: Date;
    previous_bootstrap: Route;
    previous_legacy: Route;
    current_bootstrap: Route;
    current_legacy: Route;
  }>(
    `SELECT p.original_origin, h.revision, h.changed_at,
            h.previous_bootstrap, h.previous_legacy, h.current_bootstrap, h.current_legacy
     FROM public.installations i JOIN public.projects p ON p.id = i.project_id
     LEFT JOIN public.distribution_history h
       ON h.project_id = i.project_id AND h.installation_id = i.id
     WHERE i.project_id = $1 AND i.id = $2
     ORDER BY h.changed_at DESC, h.id DESC LIMIT 25`,
    [projectId, installationId],
  );
  if (!labOrigin(rows[0]?.original_origin)) return null;
  const changes: DistributionChange[] = [];
  for (const row of rows) {
    if (row.revision === null) continue;
    changes.push({
      revision: row.revision,
      changedAt: row.changed_at.toISOString(),
      previous: {
        bootstrap: row.previous_bootstrap,
        legacy: row.previous_legacy,
      },
      current: { bootstrap: row.current_bootstrap, legacy: row.current_legacy },
    });
  }
  return changes;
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
    const current = await client.query<Distribution>(
      `SELECT ${columns} FROM public.installations
       WHERE project_id = $1 AND id = $2 FOR UPDATE`,
      ids,
    );
    const previous = current.rows[0];
    if (!previous) return null;
    if (previous.revision !== revision.toLowerCase())
      throw new DistributionConflictError("Distribuição já alterada");
    if (previous.bootstrap === bootstrap && previous.legacy === legacy)
      return previous;

    const { rows } = await client.query<Distribution>(
      `UPDATE public.installations
       SET bootstrap_route = $3, legacy_route = $4, distribution_revision = gen_random_uuid()
       WHERE project_id = $1 AND id = $2
       RETURNING ${columns}`,
      [...ids, bootstrap, legacy],
    );
    if (!rows.length)
      throw new DistributionConflictError("Distribuição já alterada");
    const saved = rows[0];
    await client.query(
      `INSERT INTO public.distribution_history
         (project_id, installation_id, revision, previous_bootstrap, previous_legacy,
          current_bootstrap, current_legacy)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        ...ids,
        saved.revision,
        previous.bootstrap,
        previous.legacy,
        saved.bootstrap,
        saved.legacy,
      ],
    );
    return saved;
  });
}
