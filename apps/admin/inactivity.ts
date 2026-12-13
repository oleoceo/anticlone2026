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
  }>(
    `SELECT statement_timestamp() AS checked,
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
     WHERE i.project_id = $1 AND i.id = $2
     GROUP BY i.id`,
    [projectId, installationId, hours],
  );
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
