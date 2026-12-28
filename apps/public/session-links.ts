import type { Pool, PoolClient } from "pg";
import { createHash, randomBytes } from "node:crypto";

export type LocalScope = {
  installation: string;
  project: string;
  original: string;
  copy: string;
};

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const expireSql = `
    WITH expired AS (
      DELETE FROM public.active_session_links
      WHERE expires_at <= statement_timestamp() AND ($1::uuid IS NULL OR (installation_id=$1 AND project_id=$2 AND origin=ANY($3::text[])))
      RETURNING project_id, installation_id, origin, session_hash
    ), expired_attempts AS (
      -- A cascata já cobre as tentativas dos vínculos removidos nesta instrução.
      DELETE FROM public.execution_attempts AS a
      WHERE a.expires_at <= statement_timestamp() AND ($1::uuid IS NULL OR (a.installation_id=$1 AND a.project_id=$2 AND a.origin=ANY($3::text[])))
        AND NOT EXISTS (
          SELECT FROM expired AS e
          WHERE (e.project_id, e.installation_id, e.origin, e.session_hash)
              = (a.project_id, a.installation_id, a.origin, a.session_hash)
        )
    )
    UPDATE public.observations AS o
    SET session_hash = NULL
    FROM expired AS e
    WHERE o.installation_id = e.installation_id
      AND o.session_hash = e.session_hash
      AND (o.payload->>'origin' = e.origin OR NULLIF(o.payload->>'origin', '') IS NULL)
  `;

const upsertSql = `INSERT INTO public.active_session_links
       (project_id,installation_id,origin,lookup_hash,session_hash,expires_at)
     VALUES ($1,$2,$3,$4,$5,statement_timestamp()+interval '24 hours')
     ON CONFLICT (project_id,installation_id,origin,lookup_hash)
     DO UPDATE SET expires_at=clock_timestamp()+interval '24 hours'
     WHERE active_session_links.expires_at > clock_timestamp()
     RETURNING session_hash`;

export async function checkSessionWrites(db: Pool) {
  await db.query("EXPLAIN " + expireSql, [null, null, null]);
  await db.query("EXPLAIN " + upsertSql, [null, null, null, null, null]);
}

export async function cleanupExpiredSessionLinks(
  db: Pool | PoolClient,
  scope?: LocalScope,
): Promise<void> {
  await db.query(expireSql, [
    scope?.installation ?? null,
    scope?.project ?? null,
    scope ? [scope.original, scope.copy] : null,
  ]);
}

export async function refreshSessionLink(
  db: Pool | PoolClient,
  installationId: unknown,
  origin: unknown,
  sessionId: unknown,
  scope?: LocalScope,
): Promise<string | null> {
  if (
    typeof installationId !== "string" ||
    !UUID.test(installationId) ||
    typeof sessionId !== "string" ||
    !UUID.test(sessionId) ||
    typeof origin !== "string"
  )
    return null;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return null;
  }
  if (
    parsed.origin !== origin ||
    !["http:", "https:"].includes(parsed.protocol)
  )
    return null;
  await cleanupExpiredSessionLinks(db, scope);
  const {
    rows: [installation],
  } = await db.query<{ project_id: string }>(
    "SELECT project_id FROM public.installations WHERE id=$1",
    [installationId],
  );
  if (!installation) return null;
  const lookupHash = sessionLookupHash(
    installation.project_id,
    installationId,
    origin,
    sessionId,
  );
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await db.query<{ session_hash: string }>(upsertSql, [
      installation.project_id,
      installationId,
      origin,
      lookupHash,
      randomBytes(32).toString("hex"),
    ]);
    if (result.rows.length) return result.rows[0].session_hash;
    // Expired between cleanup and the row lock. Remove old evidence links before retrying.
    await cleanupExpiredSessionLinks(db, scope);
  }
  return null;
}

export function sessionLookupHash(
  projectId: string,
  installationId: string,
  origin: string,
  sessionId: string,
) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        projectId.toLowerCase(),
        installationId.toLowerCase(),
        origin,
        sessionId.toLowerCase(),
      ]),
    )
    .digest("hex");
}
