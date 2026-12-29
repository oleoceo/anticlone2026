import { displayVersion } from "../../packages/contracts/index.js";
import type { Pool } from "pg";
import type { HomologationOrigins } from "../shared/https-destination.js";
import { labOrigin } from "./origin-access.js";

export type Installation = {
  id: string;
  projectId: string;
  name: string | null;
};

export class InstallationConflictError extends Error {
  constructor() {
    super("requestId já usado com outro nome");
  }
}

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function createInstallation(
  db: Pool,
  projectId: string,
  input: unknown,
  homologationOriginal?: string,
): Promise<Installation | null> {
  if (typeof projectId !== "string" || !uuid.test(projectId)) return null;
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => key !== "requestId" && key !== "name") ||
    !Object.hasOwn(input, "requestId") ||
    !("requestId" in input)
  ) {
    throw new TypeError("Instalação inválida");
  }

  const { requestId } = input;
  if (typeof requestId !== "string" || !uuid.test(requestId)) {
    throw new TypeError("requestId inválido");
  }

  let name: string | null = null;
  if (Object.hasOwn(input, "name")) {
    const raw = "name" in input ? input.name : undefined;
    name = typeof raw === "string" ? raw.trim() : "";
    if (!name || [...name].length > 80 || name.includes("\0")) {
      throw new TypeError("Nome inválido");
    }
  }

  // O índice arbitra solicitações concorrentes. A releitura usa um novo snapshot.
  const result = await db.query<{
    id: string | null;
    projectId: string;
    name: string | null;
  }>(
    `WITH eligible AS (
       SELECT id FROM public.projects
       WHERE id = $1 AND NOT archived
         AND CASE WHEN $4::text IS NOT NULL THEN original_origin=$4
             WHEN original_origin ~ '^http://127[.]0[.]0[.]1:[1-9][0-9]{0,4}$'
               THEN substring(original_origin FROM ':([0-9]{1,5})$')::int BETWEEN 1 AND 65535
                    AND original_origin <> 'http://127.0.0.1:80'
             ELSE false END
       FOR SHARE
     ), saved AS (
       INSERT INTO public.installations AS i (id, project_id, request_id, name)
       SELECT gen_random_uuid(), id, $2, $3 FROM eligible
       ON CONFLICT (project_id, request_id) DO NOTHING
       RETURNING i.id, i.name
     )
     SELECT saved.id, eligible.id AS "projectId", saved.name
     FROM eligible LEFT JOIN saved ON true`,
    [projectId, requestId, name, homologationOriginal ?? null],
  );
  const row = result.rows[0];
  if (!row) return null;
  if (!row.id) {
    const repeated = await db.query<Installation>(
      'SELECT id, project_id AS "projectId", name FROM public.installations WHERE project_id=$1 AND request_id=$2',
      [projectId, requestId],
    );
    const existing = repeated.rows[0];
    if (!existing || existing.name !== name)
      throw new InstallationConflictError();
    return existing;
  }
  return { id: row.id, projectId: row.projectId, name: row.name };
}

export type Receipt = {
  source: "runtime" | "legacy";
  total: number;
  version: string | null;
  receivedAt: string;
  origin: string | null;
};

export async function verifyInstallation(
  db: Pool,
  projectId: string,
  installationId: string,
  homologation?: HomologationOrigins,
): Promise<Receipt[] | null> {
  if (!uuid.test(projectId) || !uuid.test(installationId)) return null;
  const result = await db.query<{ receipts: Receipt[] }>(
    `
 SELECT ARRAY(
   SELECT DISTINCT ON (o.source) json_build_object(
     'source',o.source,'total',count(*) OVER (PARTITION BY o.source),
     'version',o.payload->>'artifactVersion',
     'receivedAt',to_char(o.received_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
     'origin',CASE WHEN o.payload->>'context'=CASE WHEN $3::boolean THEN 'https' ELSE 'http' END THEN o.payload->>'origin' END)
   FROM observations o WHERE o.installation_id=i.id
   ORDER BY o.source,o.received_at DESC,o.event_id DESC
 ) receipts FROM installations i WHERE project_id=$1 AND id=$2`,
    [projectId, installationId, !!homologation],
  );
  const receipts = result.rows[0]?.receipts;
  if (!receipts) return null;
  for (const entry of receipts) {
    entry.version = displayVersion(entry.version);
    if (
      homologation
        ? entry.origin !== homologation.original &&
          entry.origin !== homologation.copy
        : !labOrigin(entry.origin)
    )
      entry.origin = null;
  }
  return receipts;
}
