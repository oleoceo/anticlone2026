import type { Pool, PoolClient } from "pg";
import { labOrigin, validId } from "../admin/origin-access.js";
import { sessionLookupHash } from "../public/session-links.js";

type Instance = {
  projectId: string;
  installationId: string;
  original: string;
  copy: string;
};
type EvidenceRequest = {
  incidentId: string;
  sessionId: string;
  path: "/" | "/vendas";
};

// The lab instance comes from the server. A read must never refresh a session.
export async function readIncidentSession(
  db: Pool | PoolClient,
  instance: Instance,
  request: EvidenceRequest,
) {
  if (!validIncidentScope(instance, request)) return null;
  const { projectId, installationId, original, copy } = instance;
  const { incidentId, sessionId, path } = request;
  const lookup = sessionLookupHash(projectId, installationId, copy, sessionId);
  const {
    rows: [row],
  } = await db.query<{ checked: Date; expires: Date }>(
    `SELECT statement_timestamp() AS checked, s.expires_at AS expires
 FROM public.active_session_links s
 JOIN public.projects p ON p.id=s.project_id
 JOIN public.incidents i ON i.project_id=p.id AND i.id=$3
 WHERE p.id=$1 AND s.installation_id=$2 AND s.origin=$4 AND s.lookup_hash=$5
 AND p.original_origin=$6 AND NOT p.archived AND i.closed_at IS NULL
 AND i.hostname='127.0.0.1' AND s.expires_at>statement_timestamp()
 AND NOT EXISTS (SELECT FROM public.authorized_origins WHERE project_id=p.id AND origin=$4)
 AND NOT EXISTS (SELECT FROM public.authorized_paths WHERE project_id=p.id AND origin=$4 AND path=$7)
 AND NOT EXISTS (SELECT FROM public.pages WHERE project_id=p.id AND path=$7 AND (archived OR paused))
 AND EXISTS (
 SELECT FROM public.incident_evidence e
 JOIN public.observations o USING(installation_id,source,event_id)
 WHERE e.project_id=p.id AND e.incident_id=i.id AND e.installation_id=s.installation_id
 AND o.session_hash=s.session_hash AND o.payload->>'origin'=s.origin
 AND o.payload->>'context'='http' AND o.payload->>'pagePath'=$7
 )`,
    [projectId, installationId, incidentId, copy, lookup, original, path],
  );
  if (!row || row.expires.getTime() <= row.checked.getTime()) return null;
  return {
    checkedAtMs: row.checked.getTime(),
    expiresAtMs: row.expires.getTime(),
  };
}

export function validIncidentScope(
  instance: Instance,
  request: EvidenceRequest,
) {
  const { projectId, installationId, original, copy } = instance;
  const { incidentId, sessionId, path } = request;
  return !(
    ![projectId, installationId, incidentId, sessionId].every(validId) ||
    sessionId[14] !== "4" ||
    !labOrigin(original) ||
    !labOrigin(copy) ||
    copy === original ||
    (path !== "/" && path !== "/vendas")
  );
}
