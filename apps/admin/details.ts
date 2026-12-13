import type { Pool } from "pg";

export type ProjectDetails = {
  id: string;
  name: string;
  originalOrigin: string;
  description: string | null;
  revision: string;
  archived: boolean;
  alertsPaused: boolean;
  ticketCents: number | null;
  conversionBps: number | null;
  installations: Array<{
    id: string;
    name: string | null;
    runtime: number;
    legacy: number;
    runtimeAt: string | null;
    legacyAt: string | null;
  }>;
};

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function projectDetails(
  db: Pool,
  id: string,
): Promise<ProjectDetails | null> {
  if (typeof id !== "string" || !uuid.test(id)) return null;

  const result = await db.query<ProjectDetails>(
    `SELECT p.id,p.archived, p.alerts_paused AS "alertsPaused", p.revision, p.ticket_cents AS "ticketCents", p.conversion_bps AS "conversionBps", p.name, p.description, p.original_origin AS "originalOrigin",
            ARRAY(
              SELECT json_build_object(
                'id', i.id, 'name', i.name,
                'runtime', count(*) FILTER (WHERE o.source = 'runtime'),
                'runtimeAt',to_char((max(o.received_at) FILTER(WHERE o.source='runtime')) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                'legacyAt',to_char((max(o.received_at) FILTER(WHERE o.source='legacy')) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                'legacy', count(*) FILTER (WHERE o.source = 'legacy')
              )
              FROM public.installations i
              LEFT JOIN public.observations o ON o.installation_id = i.id
              WHERE i.project_id = p.id
              GROUP BY i.id
              ORDER BY i.id
            ) AS installations
     FROM public.projects p
     WHERE p.id = $1`,
    [id],
  );
  return result.rows[0] ?? null;
}
