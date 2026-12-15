import {
  linkedSessionMetrics,
  type SessionMetrics,
} from "../../packages/analytics/session-metrics.js";
import type { Pool } from "pg";
import {
  incidentConditions,
  incidentSummary,
  incidentSessionLink,
  type Incident,
  type IncidentFilters,
} from "./incidents.js";
import { validId } from "./origin-access.js";
import { parseOverviewDomain } from "./overview-domain.js";
import { parseOverviewPeriod } from "./overview-period.js";

type Filters = IncidentFilters & { project?: string; cursor?: string };
type Entry = Incident & {
  projectId: string;
  projectName: string;
  archived: boolean;
  sessionMetrics: SessionMetrics;
};
export type IncidentPage = { items: Entry[]; nextCursor: string | null };

export function validCursor(value: unknown): value is string {
  if (typeof value !== "string" || value.length !== 64) return false;
  const [stamp, id] = value.split("|");
  if (
    !stamp ||
    !id ||
    !validId(id) ||
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{6}Z$/.test(stamp)
  )
    return false;
  const date = stamp.slice(0, 10);
  return parseOverviewPeriod({ from: date, to: date }) !== null;
}

export function parseIncidentQuery(
  query: unknown,
  center = false,
): Filters | null {
  if (!query || typeof query !== "object" || Array.isArray(query)) return null;
  const {
    status,
    domain: rawDomain,
    traffic,
    from,
    to,
    project,
    cursor,
    ...extra
  } = query as Record<string, unknown>;
  const domain = parseOverviewDomain(rawDomain);
  if (
    Object.keys(extra).length ||
    domain === null ||
    (traffic !== undefined &&
      traffic !== "paid" &&
      traffic !== "organic" &&
      traffic !== "referral" &&
      traffic !== "unknown" &&
      traffic !== "unavailable") ||
    (status !== undefined && status !== "active" && status !== "closed") ||
    (project !== undefined &&
      (!center || typeof project !== "string" || !validId(project))) ||
    (cursor !== undefined && (!center || !validCursor(cursor)))
  )
    return null;
  const dates =
    from === undefined && to === undefined
      ? {}
      : parseOverviewPeriod({ from, to });
  if (!dates || typeof dates === "number") return null;
  return {
    ...dates,
    ...(traffic ? { traffic } : {}),
    ...(status ? { status } : {}),
    ...(domain ? { domain } : {}),
    ...(project ? { project } : {}),
    ...(cursor ? { cursor } : {}),
  };
}

export async function listIncidentCenter(
  db: Pool,
  filters: Filters = {},
): Promise<IncidentPage> {
  const { project, status, domain, from, to, cursor } = filters;
  const [stamp, id] = cursor?.split("|") ?? [];
  // O cursor mantém os seis dígitos de microssegundos do PostgreSQL.
  const { rows } = await db.query<{
    item: Omit<Entry, "sessionMetrics">;
    position: string;
    linked: number;
    unlinked: number;
  }>(
    `
 WITH candidates AS MATERIALIZED (
 SELECT i.id,i.project_id,i.opened_at FROM public.incidents i
 WHERE ($1::uuid IS NULL OR i.project_id=$1)
 ${incidentConditions}
 AND ($7::timestamptz IS NULL OR (i.opened_at,i.id)<($7::timestamptz,$8::uuid))
 ORDER BY i.opened_at DESC,i.id DESC LIMIT 51)
 SELECT metrics.linked, metrics.unlinked, (to_jsonb(s)||jsonb_build_object('projectId',p.id,'projectName',p.name,'archived',p.archived)) AS item,
 to_char(c.opened_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')||'|'||c.id::text AS position
 FROM candidates c JOIN public.projects p ON p.id=c.project_id
 CROSS JOIN LATERAL (${incidentSummary} AND i.id=c.id) s
 CROSS JOIN LATERAL (
   SELECT count(DISTINCT (e.installation_id,l.origin,l.session_hash))
            FILTER (WHERE l.session_hash IS NOT NULL)::float8 AS linked,
          count(*) FILTER (WHERE l.session_hash IS NULL)::float8 AS unlinked
   FROM public.incident_evidence e
   JOIN public.observations o USING (installation_id,source,event_id)
   ${incidentSessionLink}
   WHERE e.project_id=c.project_id AND e.incident_id=c.id
 ) metrics
 ORDER BY c.opened_at DESC,c.id DESC`,
    [project, status, domain, from, to, filters.traffic, stamp, id],
  );
  return {
    items: rows.slice(0, 50).map(({ item, linked, unlinked }) => ({
      ...item,
      sessionMetrics: linkedSessionMetrics(unlinked, linked),
    })),
    nextCursor: rows.length > 50 ? rows[49].position : null,
  };
}
