import type { SmtpFailure } from "../lab/smtp-failure.js";
import type { Pool } from "pg";
import type { Incident } from "./incidents.js";

export type Alert = {
  id: string;
  incidentId: string;
  hostname: string;
  createdAt: string;
  attemptedAt: string | null;
  sentAt: string | null;
  failure: SmtpFailure | null;
  delivery: Exclude<Incident["delivery"], "Sem alerta" | "Pausado na abertura">;
};

export const alertFields = `a.id, i.id AS "incidentId", i.hostname,
                to_char(a.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
                to_char(a.attempted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "attemptedAt",
                to_char(a.sent_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "sentAt",
                CASE WHEN t.state='rejected' THEN json_build_object('kind',t.state,'stage',t.stage,'smtpCode',t.smtp_code,'permanence',CASE WHEN t.smtp_code<500 THEN 'temporary' ELSE 'permanent' END)
                WHEN t.state='uncertain' THEN json_build_object('kind',t.state,'reason',t.reason) END AS failure,
                CASE WHEN a.sent_at IS NOT NULL AND t.recipient='brevo' THEN 'Aceito pela Brevo' WHEN a.sent_at IS NOT NULL THEN 'Entregue localmente'
                     WHEN t.smtp_code BETWEEN 400 AND 499 THEN 'Rejeição temporária'
                     WHEN t.smtp_code BETWEEN 500 AND 599 THEN 'Rejeição permanente'
                     WHEN a.attempted_at IS NOT NULL THEN 'Sem confirmação'
                     WHEN p.alerts_paused OR p.archived THEN 'Fila pausada' ELSE 'Na fila' END AS delivery`;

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
         SELECT ${alertFields}
         FROM public.incidents i
         JOIN public.outbox a ON a.incident_id=i.id
         LEFT JOIN public.notification_attempts t ON t.outbox_id=a.id
         WHERE i.project_id=p.id AND a.type='initial'
         ORDER BY a.created_at DESC, a.id DESC LIMIT 50
       ) s
     ) AS alerts FROM public.projects p WHERE p.id=$1`,
    [projectId],
  );
  return rows[0]?.alerts ?? null;
}
