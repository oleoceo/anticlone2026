import type { Pool } from "pg";
import { labOrigin, validId, withProject } from "./origin-access.js";

export type Endpoint = "default" | "alternate";
export type EndpointSelection = {
  mode: "shared" | "individual";
  runtime: Endpoint;
  legacy: Endpoint;
  revision: string;
};
export class EndpointConflictError extends Error {}

function isEndpoint(value: unknown): value is Endpoint {
  return value === "default" || value === "alternate";
}

function parseEndpointSelection(input: unknown): EndpointSelection {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new TypeError("Seleção de endpoints inválida");

  // Leia apenas dados próprios, sem executar getters nem converter valores.
  const fields = Object.getOwnPropertyDescriptors(input);
  const mode: unknown = fields.mode?.value;
  const runtime: unknown = fields.runtime?.value;
  const legacy: unknown = fields.legacy?.value;
  const revision: unknown = fields.revision?.value;
  if (
    Reflect.ownKeys(fields).length !== 4 ||
    (mode !== "shared" && mode !== "individual") ||
    (mode === "shared" && runtime !== legacy) ||
    !isEndpoint(runtime) ||
    !isEndpoint(legacy) ||
    typeof revision !== "string" ||
    !validId(revision)
  )
    throw new TypeError("Seleção de endpoints inválida");
  return { mode, runtime, legacy, revision };
}

const columns = `endpoint_mode AS mode, runtime_endpoint AS runtime, legacy_endpoint AS legacy,
                 endpoint_revision AS revision`;

export async function getEndpointSelection(
  db: Pool,
  projectId: string,
  installationId: string,
): Promise<EndpointSelection | null> {
  if (!validId(projectId) || !validId(installationId)) return null;
  const { rows } = await db.query<
    EndpointSelection & { original_origin: string }
  >(
    `SELECT p.original_origin, ${columns}
     FROM public.installations i JOIN public.projects p ON p.id = i.project_id
     WHERE i.project_id = $1 AND i.id = $2`,
    [projectId, installationId],
  );
  const row = rows[0];
  if (!row || !labOrigin(row.original_origin)) return null;
  const { mode, runtime, legacy, revision } = row;
  return { mode, runtime, legacy, revision };
}

export async function saveEndpointSelection(
  db: Pool,
  projectId: string,
  installationId: string,
  input: unknown,
): Promise<EndpointSelection | null> {
  if (!validId(projectId) || !validId(installationId)) return null;
  const { mode, runtime, legacy, revision } = parseEndpointSelection(input);
  return withProject(db, projectId, async (client) => {
    const ids = [projectId, installationId];
    const current = await client.query<EndpointSelection>(
      `SELECT ${columns} FROM public.installations
       WHERE project_id = $1 AND id = $2 FOR UPDATE`,
      ids,
    );
    const previous = current.rows[0];
    if (!previous) return null;
    if (previous.revision !== revision.toLowerCase())
      throw new EndpointConflictError("Seleção de endpoints já alterada");
    if (
      previous.mode === mode &&
      previous.runtime === runtime &&
      previous.legacy === legacy
    )
      return previous;

    const { rows } = await client.query<EndpointSelection>(
      `UPDATE public.installations
       SET endpoint_mode = $5, runtime_endpoint = $3, legacy_endpoint = $4, endpoint_revision = gen_random_uuid()
       WHERE project_id = $1 AND id = $2
       RETURNING ${columns}`,
      [...ids, runtime, legacy, mode],
    );
    if (!rows.length)
      throw new EndpointConflictError("Seleção de endpoints já alterada");
    return rows[0];
  });
}
