import type { Pool } from "pg";

export type Activity = {
  hours: 1 | 24 | 168;
  checkedAt: string;
  runtimeAt: string | null;
  legacyAt: string | null;
  runtimeRecent: boolean;
  legacyRecent: boolean;
  state: "recent" | "inactive" | "unknown";
};

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const perInstallation = `SELECT statement_timestamp() AS checked,
            max(o.received_at) FILTER (WHERE o.source = 'runtime') AS runtime,
            max(o.received_at) FILTER (WHERE o.source = 'legacy') AS legacy,
            coalesce(max(o.received_at) FILTER(WHERE o.source='runtime') >= statement_timestamp()-make_interval(hours=>$3),false) runtime_recent,
            coalesce(max(o.received_at) FILTER(WHERE o.source='legacy') >= statement_timestamp()-make_interval(hours=>$3),false) legacy_recent,
            CASE
              WHEN max(o.received_at) IS NULL THEN 'unknown'
              WHEN max(o.received_at) >= statement_timestamp() - make_interval(hours => $3)
                THEN 'recent'
              ELSE 'inactive'
            END AS state
     FROM public.installations i
     LEFT JOIN observations o ON o.installation_id = i.id
       AND o.received_at <= statement_timestamp()
     WHERE i.project_id = $1 AND ($2::uuid IS NULL OR i.id = $2)
     GROUP BY i.id`;

export async function installationActivity(
  db: Pool,
  projectId: string,
  installationId: string,
  hours: unknown,
): Promise<Activity | null> {
  if (hours !== 1 && hours !== 24 && hours !== 168)
    throw new TypeError("Janela inválida. Use 1, 24 ou 168 horas.");
  if (
    typeof projectId !== "string" ||
    !uuid.test(projectId) ||
    typeof installationId !== "string" ||
    !uuid.test(installationId)
  )
    return null;

  const result = await db.query<{
    checked: Date;
    runtime: Date | null;
    legacy: Date | null;
    runtime_recent: boolean;
    legacy_recent: boolean;
    state: Activity["state"];
  }>(perInstallation, [projectId, installationId, hours]);
  const row = result.rows[0];
  if (!row) return null;
  return {
    hours,
    checkedAt: row.checked.toISOString(),
    runtimeAt: row.runtime?.toISOString() ?? null,
    legacyAt: row.legacy?.toISOString() ?? null,
    state: row.state,
    runtimeRecent: row.runtime_recent,
    legacyRecent: row.legacy_recent,
  };
}

export type ProjectActivity = Pick<
  Activity,
  "hours" | "checkedAt" | "runtimeAt" | "legacyAt"
> & {
  total: number;
  recent: number;
  inactive: number;
  unknown: number;
  runtimeRecent: number;
  legacyRecent: number;
};

export async function projectActivity(
  db: Pool,
  projectId: string,
  hours: unknown,
): Promise<ProjectActivity | null> {
  if (hours !== 1 && hours !== 24 && hours !== 168)
    throw new TypeError("Janela inválida. Use 1, 24 ou 168 horas.");
  if (typeof projectId !== "string" || !uuid.test(projectId)) return null;
  const {
    rows: [row],
  } = await db.query<
    Omit<ProjectActivity, "hours" | "checkedAt" | "runtimeAt" | "legacyAt"> & {
      checked: Date;
      runtime: Date | null;
      legacy: Date | null;
    }
  >(
    `WITH activity AS (${perInstallation})
 SELECT statement_timestamp() AS checked, count(*)::int AS total,
 count(*) FILTER(WHERE state='recent')::int AS recent,
 count(*) FILTER(WHERE state='inactive')::int AS inactive,
 count(*) FILTER(WHERE state='unknown')::int AS unknown,
 max(runtime) AS runtime,max(legacy) AS legacy,
 count(*) FILTER(WHERE runtime_recent)::int AS "runtimeRecent",
 count(*) FILTER(WHERE legacy_recent)::int AS "legacyRecent"
 FROM activity HAVING EXISTS (SELECT 1 FROM public.projects WHERE id=$1)`,
    [projectId, null, hours],
  );
  if (!row) return null;
  const { checked, runtime, legacy, ...counts } = row;
  return {
    ...counts,
    hours,
    checkedAt: checked.toISOString(),
    runtimeAt: runtime?.toISOString() ?? null,
    legacyAt: legacy?.toISOString() ?? null,
  };
}
