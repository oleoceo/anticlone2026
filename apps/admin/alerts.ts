import type { Pool } from "pg";
import type { Incident } from "./incidents.js";

export type Alert = {
  id: string;
  incidentId: string;
  hostname: string;
  createdAt: string;
  attemptedAt: string | null;
  sentAt: string | null;
  delivery: Exclude<Incident["delivery"], "Sem alerta" | "Pausado na abertura">;
};

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function listAlerts(
  db: Pool,
  projectId: string,
): Promise<Alert[] | null> {
  if (typeof projectId !== "string" || !uuid.test(projectId)) return null;
  const { rows } = await db.query<{ alerts: Alert[] }>(
    `SELECT ARRAY(
       SELECT row_to_json(s) FROM (
         SELECT a.id, i.id AS "incidentId", i.hostname,
                to_char(a.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
                to_char(a.attempted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "attemptedAt",
                to_char(a.sent_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "sentAt",
                CASE WHEN a.sent_at IS NOT NULL THEN 'Entregue localmente'
                     WHEN a.attempted_at IS NOT NULL THEN 'Sem confirmação'
                     WHEN p.alerts_paused OR p.archived THEN 'Fila pausada' ELSE 'Na fila' END AS delivery
         FROM public.incidents i
         JOIN public.outbox a ON a.incident_id=i.id
         WHERE i.project_id=p.id AND a.type='initial'
         ORDER BY a.created_at DESC, a.id DESC LIMIT 50
       ) s
     ) AS alerts FROM public.projects p WHERE p.id=$1`,
    [projectId],
  );
  return rows[0]?.alerts ?? null;
}
