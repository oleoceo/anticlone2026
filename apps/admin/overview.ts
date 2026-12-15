import {
  commercialEstimate,
  type ArrivalGroup,
} from "../../packages/analytics/commercial-estimate.js";
import {
  linkedSessionMetrics,
  type SessionMetrics,
} from "../../packages/analytics/session-metrics.js";
import { parseOverviewPeriod } from "./overview-period.js";
import type { Pool } from "pg";

type ActionSessions = {
  evaluated: number;
  eligible: number;
  selected: number;
  attempted: number;
  redirected: number;
  arrived: number;
};

export type Overview = {
  actionSessions: Record<"page" | "conversion", ActionSessions>;
  estimate: ReturnType<typeof commercialEstimate>;
  sessionMetrics: SessionMetrics;
  arrivals: { page: number; conversion: number };
  projects: number;
  active: number;
  opened: number;
  trend: { from: string; to: string; opened: number }[];
  coverage: {
    complete: number;
    partial: number;
    unverified: number;
    runtimeAt: string | null;
    legacyAt: string | null;
  };
  recent: {
    id: string;
    projectId: string;
    projectName: string;
    hostname: string;
    openedAt: string;
    closedAt: string | null;
  }[];
};

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function overview(
  db: Pool,
  projectId: string | null,
  period: number | { from: string; to: string },
  domain?: string,
): Promise<Overview | null> {
  const valid =
    typeof period === "number"
      ? [7, 30, 90].includes(period)
      : period != null &&
        "from" in period &&
        parseOverviewPeriod(period) !== null;
  if (
    (projectId !== null &&
      (typeof projectId !== "string" || !uuid.test(projectId))) ||
    !valid
  )
    return null;

  type Row = Omit<Overview, "sessionMetrics" | "estimate"> & {
    groups: ArrivalGroup[];
    configured: boolean;
    unlinked: number;
    linked: number;
  };
  const result = await db.query<Row>(
    `WITH selected AS (
       SELECT id, name, ticket_cents, conversion_bps FROM public.projects
       WHERE ($1::uuid IS NULL AND NOT archived) OR id = $1
     ), valid_attempts AS (
       SELECT a.attempt_id,a.project_id,a.installation_id,a.origin,a.session_hash,
              a.action,a.category,a.evaluated_at,a.eligible,a.selected,
              p.ticket_cents,p.conversion_bps
       FROM public.execution_attempts a
       JOIN selected p ON p.id=a.project_id
       JOIN public.active_session_links s USING(project_id,installation_id,origin,session_hash)
       WHERE least(a.expires_at,s.expires_at)>statement_timestamp()
         AND ($5::text IS NULL OR split_part(split_part(a.origin, '/', 3), ':', 1)=$5)
     ), confirmed AS (
       SELECT a.action,a.category,a.ticket_cents,a.conversion_bps
       FROM valid_attempts a
       JOIN public.execution_events ev USING(attempt_id)
       WHERE ev.kind='destination' AND ev.status=200 AND a.selected AND a.eligible
         AND CASE WHEN $2::int IS NOT NULL THEN
           ev.occurred_at BETWEEN now() - $2::int * interval '24 hours' AND now()
         ELSE ev.occurred_at >= ($3::date::timestamp AT TIME ZONE 'UTC')
           AND ev.occurred_at < (($4::date + 1)::timestamp AT TIME ZONE 'UTC') END
     ), evaluated_sessions AS (
       SELECT a.action, bool_or(a.eligible) AS eligible, bool_or(a.selected) AS selected,
              bool_or(e.kind IN ('navigation','click')) AS attempted,
              bool_or(e.kind='redirect' AND e.status=303) AS redirected,
              bool_or(e.kind='destination' AND e.status=200) AS arrived
       FROM valid_attempts a
       LEFT JOIN public.execution_events e ON e.attempt_id=a.attempt_id AND a.selected AND a.eligible
       WHERE CASE WHEN $2::int IS NOT NULL THEN
         a.evaluated_at BETWEEN now() - $2::int * interval '24 hours' AND now()
       ELSE a.evaluated_at >= ($3::date::timestamp AT TIME ZONE 'UTC')
         AND a.evaluated_at < (($4::date + 1)::timestamp AT TIME ZONE 'UTC') END
       GROUP BY a.project_id,a.installation_id,a.origin,a.session_hash,a.action
     ), action_totals AS (
       SELECT k.action, json_build_object(
         'evaluated',count(s.action),
         'eligible',count(*) FILTER (WHERE s.eligible),
         'selected',count(*) FILTER (WHERE s.selected),
         'attempted',count(*) FILTER (WHERE s.attempted),
         'redirected',count(*) FILTER (WHERE s.redirected),
         'arrived',count(*) FILTER (WHERE s.arrived)) AS totals
       FROM (VALUES ('page'),('conversion')) k(action)
       LEFT JOIN evaluated_sessions s ON s.action=k.action
       GROUP BY k.action
     ), per_installation AS (
       SELECT i.id,
              max(o.received_at) FILTER (WHERE o.source = 'runtime') AS runtime_at,
              max(o.received_at) FILTER (WHERE o.source = 'legacy') AS legacy_at
       FROM public.installations i JOIN selected p ON p.id = i.project_id
       LEFT JOIN public.observations o ON o.installation_id = i.id
       GROUP BY i.id
     ), scoped AS (
       SELECT i.id, i.project_id, p.name, i.hostname, i.opened_at, i.closed_at
       FROM public.incidents i JOIN selected p ON p.id=i.project_id
       WHERE $5::text IS NULL OR lower(rtrim(i.hostname, '.') COLLATE "C")=$5
     ), evidence AS (
       SELECT e.project_id, o.installation_id, o.payload->>'origin' AS origin, o.session_hash,
              o.session_hash IS NOT NULL AND EXISTS (
                SELECT 1 FROM public.active_session_links s
                WHERE s.project_id=e.project_id AND s.installation_id=o.installation_id
                  AND s.origin=o.payload->>'origin' AND s.session_hash=o.session_hash
                  AND s.expires_at > statement_timestamp()
              ) AS linked
       FROM scoped i
       JOIN public.incident_evidence e ON (e.project_id,e.incident_id)=(i.project_id,i.id)
       JOIN public.observations o ON (o.installation_id,o.source,o.event_id)=(e.installation_id,e.source,e.event_id)
       WHERE CASE WHEN $2::int IS NOT NULL THEN
         o.received_at BETWEEN now() - $2::int * interval '24 hours' AND now()
       ELSE o.received_at >= ($3::date::timestamp AT TIME ZONE 'UTC')
         AND o.received_at < (($4::date + 1)::timestamp AT TIME ZONE 'UTC') END
     ), openings AS (
       SELECT i.* FROM scoped i WHERE CASE WHEN $2::int IS NOT NULL THEN
       i.opened_at BETWEEN now() - $2::int * interval '24 hours' AND now()
       ELSE i.opened_at >= ($3::date::timestamp AT TIME ZONE 'UTC')
       AND i.opened_at < (($4::date + 1)::timestamp AT TIME ZONE 'UTC') END
     ), bounds AS (
       SELECT coalesce($3::date, (now() AT TIME ZONE 'UTC')::date - $2::int) AS start_day,
              coalesce($4::date, (now() AT TIME ZONE 'UTC')::date) AS end_day
     ), spans AS (
       SELECT *, 1 + (end_day - start_day) / 91 AS stride FROM bounds
     ), counts AS (
       SELECT ((opened_at AT TIME ZONE 'UTC')::date - start_day) / stride AS bucket,
              count(*) AS opened
       FROM openings CROSS JOIN spans GROUP BY 1
     )
     SELECT count(*)::float8 AS projects,
            count(*) FILTER (WHERE ticket_cents IS NOT NULL AND conversion_bps IS NOT NULL)>0 AS configured,
            ARRAY(
              SELECT json_build_object(
                'from', to_char((start_day + bucket * stride)::timestamp,'YYYY-MM-DD'),
                'to', to_char(least(end_day,start_day + (bucket+1)*stride - 1)::timestamp,'YYYY-MM-DD'),
                'opened', coalesce(counts.opened,0))
              FROM spans CROSS JOIN LATERAL generate_series(0,(end_day-start_day)/stride) series(bucket)
              LEFT JOIN counts USING(bucket)
              ORDER BY bucket
            ) AS trend,
            (SELECT count(*)::float8 FROM scoped WHERE closed_at IS NULL AND opened_at <= now()) AS active,
            (SELECT json_object_agg(action,totals) FROM action_totals) AS "actionSessions",
            (SELECT json_build_object(
                'page', count(*) FILTER (WHERE action='page'),
                'conversion', count(*) FILTER (WHERE action='conversion'))
             FROM confirmed) AS arrivals,
            ARRAY(
              SELECT json_build_object('category',category,'arrivals',count(*),
                 'ticketCents',ticket_cents,'conversionBps',conversion_bps)
              FROM confirmed WHERE action='conversion'
              GROUP BY category,ticket_cents,conversion_bps ORDER BY category
            ) AS groups,
            (SELECT count(*)::float8 FROM evidence WHERE NOT linked) AS unlinked,
            (SELECT count(DISTINCT (project_id, installation_id, origin, session_hash))::float8
             FROM evidence WHERE linked) AS linked,
            (SELECT count(*)::float8 FROM openings) AS opened,
            (SELECT json_build_object(
               'complete', count(*) FILTER (WHERE num_nonnulls(runtime_at, legacy_at) = 2),
               'partial', count(*) FILTER (WHERE num_nonnulls(runtime_at, legacy_at) = 1),
               'unverified', count(*) FILTER (WHERE num_nonnulls(runtime_at, legacy_at) = 0),
               'runtimeAt', to_char(max(runtime_at) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
               'legacyAt', to_char(max(legacy_at) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
             ) FROM per_installation) AS coverage,
            ARRAY(
              SELECT json_build_object(
                'id', id, 'projectId', project_id, 'projectName', name,
                'hostname', hostname,
                'openedAt', to_char(opened_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                'closedAt', to_char(closed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
              )
              FROM openings ORDER BY opened_at DESC, id DESC LIMIT 5
            ) AS recent
     FROM selected
     HAVING $1::uuid IS NULL OR count(*) > 0`,
    typeof period === "number"
      ? [projectId, period, null, null, domain ?? null]
      : [projectId, null, period.from, period.to, domain ?? null],
  );
  if (!result.rows.length) return null;
  const { unlinked, linked, groups, configured, ...overview } = result.rows[0];
  return {
    ...overview,
    estimate: commercialEstimate(groups, projectId !== null, configured),
    sessionMetrics: linkedSessionMetrics(unlinked, linked),
  };
}
