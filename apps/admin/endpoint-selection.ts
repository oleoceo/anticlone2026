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

export type EndpointChange = {
  revision: string;
  changedAt: string;
  previous: Omit<EndpointSelection, "revision">;
  current: Omit<EndpointSelection, "revision">;
};

export async function listEndpointHistory(
  db: Pool,
  projectId: string,
  installationId: string,
): Promise<EndpointChange[] | null> {
  if (!validId(projectId) || !validId(installationId)) return null;
  const { rows } = await db.query<{
    original_origin: string;
    revision: string | null;
    changed_at: Date;
    previous_mode: EndpointSelection["mode"];
    previous_runtime: Endpoint;
    previous_legacy: Endpoint;
    current_mode: EndpointSelection["mode"];
    current_runtime: Endpoint;
    current_legacy: Endpoint;
  }>(
    `SELECT p.original_origin, h.revision, h.changed_at,
            h.previous_mode, h.previous_runtime, h.previous_legacy, h.current_mode, h.current_runtime, h.current_legacy
     FROM public.installations i JOIN public.projects p ON p.id = i.project_id
     LEFT JOIN public.endpoint_history h
       ON h.project_id = i.project_id AND h.installation_id = i.id
     WHERE i.project_id = $1 AND i.id = $2
     ORDER BY h.changed_at DESC, h.id DESC LIMIT 25`,
    [projectId, installationId],
  );
  if (!labOrigin(rows[0]?.original_origin)) return null;
  const changes: EndpointChange[] = [];
  for (const row of rows) {
    if (row.revision === null) continue;
    changes.push({
      revision: row.revision,
      changedAt: row.changed_at.toISOString(),
      previous: {
        mode: row.previous_mode,
        runtime: row.previous_runtime,
        legacy: row.previous_legacy,
      },
      current: {
        mode: row.current_mode,
        runtime: row.current_runtime,
        legacy: row.current_legacy,
      },
    });
  }
  return changes;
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
    const saved = rows[0];
    await client.query(
      `INSERT INTO public.endpoint_history
       (project_id, installation_id, revision, previous_mode, previous_runtime, previous_legacy,
        current_mode, current_runtime, current_legacy)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        ...ids,
        saved.revision,
        previous.mode,
        previous.runtime,
        previous.legacy,
        saved.mode,
        saved.runtime,
        saved.legacy,
      ],
    );
    return saved;
  });
}
