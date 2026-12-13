import { parseOverviewPeriod } from "./overview-period.js";
import type { Pool } from "pg";

export type Overview = {
  projects: number;
  active: number;
  opened: number;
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

  const result = await db.query<Overview>(
    `WITH selected AS (
       SELECT id, name FROM public.projects
       WHERE ($1::uuid IS NULL AND NOT archived) OR id = $1
     ), per_installation AS (
       SELECT i.id,
              max(o.received_at) FILTER (WHERE o.source = 'runtime') AS runtime_at,
              max(o.received_at) FILTER (WHERE o.source = 'legacy') AS legacy_at
       FROM public.installations i JOIN selected p ON p.id = i.project_id
       LEFT JOIN public.observations o ON o.installation_id = i.id
       GROUP BY i.id
     ), openings AS (
       SELECT i.id, i.project_id, p.name, i.hostname, i.opened_at, i.closed_at
       FROM public.incidents i JOIN selected p ON p.id = i.project_id
       WHERE ($5::text IS NULL OR lower(rtrim(i.hostname, '.') COLLATE "C")=$5) AND CASE WHEN $2::int IS NOT NULL THEN
       i.opened_at BETWEEN now() - $2::int * interval '24 hours' AND now()
       ELSE i.opened_at >= ($3::date::timestamp AT TIME ZONE 'UTC')
       AND i.opened_at < (($4::date + 1)::timestamp AT TIME ZONE 'UTC') END
     )
     SELECT count(*)::float8 AS projects,
            (SELECT count(*)::float8 FROM public.incidents i
             JOIN selected p ON p.id = i.project_id
             WHERE ($5::text IS NULL OR lower(rtrim(i.hostname, '.') COLLATE "C")=$5) AND i.closed_at IS NULL AND i.opened_at <= now()) AS active,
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
  return result.rows[0] ?? null;
}
