import type { Pool } from "pg";
import { labOrigin, validId } from "../admin/origin-access.js";
import {
  homologationOrigins,
  type HomologationOrigins,
} from "../shared/https-destination.js";
import { assertRecoverySchema } from "../lab/startup.js";
export function localConfig(allowEphemeral = false) {
  const id = process.env.WORKER_INSTALLATION_ID ?? "";
  const copy = process.env.WORKER_COPY_ORIGIN;
  const homologation = homologationOrigins(process.env.HOMOLOGATION_ORIGINS);
  const mode = process.env.WORKER_TRANSPORT ?? "local";
  if (
    mode !== "local" &&
    (mode !== "brevo" ||
      allowEphemeral ||
      process.env.WORKER_SMTP_PORT !== undefined)
  )
    throw Error();
  const port = mode === "brevo" ? "587" : (process.env.WORKER_SMTP_PORT ?? "");
  if (
    !validId(id) ||
    typeof copy !== "string" ||
    (homologation ? copy !== homologation.copy : !labOrigin(copy)) ||
    (!(allowEphemeral && port === "0") && !/^[1-9][0-9]{0,4}$/.test(port)) ||
    Number(port) > 65535
  )
    throw Error();
  return { id, copy, port: Number(port), homologation };
}
export async function checkInstallation(
  db: Pool,
  id: string,
  copy: string,
  service: "worker" | "receipts" | "scoped",
  homologation?: HomologationOrigins,
  expectedProject?: string,
) {
  await assertRecoverySchema(db);
  if (service === "scoped")
    await db.query("SELECT receipt_service.confirm($1,$2,NULL)", [id, copy]);
  else
    await db.query(`
    SELECT id,project_id FROM public.incidents LIMIT 0;
    SELECT installation_id,source,event_id,payload FROM public.observations LIMIT 0;
    SELECT incident_id,installation_id,source,event_id FROM public.incident_evidence LIMIT 0;
    SELECT id,incident_id,installation_id,type,attempted_at,sent_at FROM public.outbox LIMIT 0;
    SELECT outbox_id,token,recipient,state,receipt_at FROM public.notification_attempts LIMIT 0;
  `);
  if (service === "receipts")
    await db.query(
      "EXPLAIN UPDATE public.notification_attempts SET receipt_at=statement_timestamp() WHERE false",
    );
  if (service === "worker")
    await db.query(`
    SELECT id,name,alerts_paused,archived FROM public.projects LIMIT 0;
    SELECT id,hostname,closed_at,alert_suppressed FROM public.incidents LIMIT 0;
    SELECT id,installation_id,source,event_id,status,available_at FROM public.jobs LIMIT 0;
    SELECT id,project_id,path,first_served_at,archived FROM public.pages LIMIT 0;
    SELECT project_id,origin FROM public.authorized_origins LIMIT 0;
    SELECT project_id,origin,path FROM public.authorized_paths LIMIT 0;
    SELECT created_at FROM public.outbox LIMIT 0;
    EXPLAIN INSERT INTO public.incidents(project_id,hostname,alert_suppressed) VALUES(NULL,NULL,NULL);
    EXPLAIN UPDATE public.incidents SET hostname=hostname WHERE false;
    EXPLAIN INSERT INTO public.incident_evidence(project_id,incident_id,installation_id,source,event_id,page_checked_at,page_id,page_served,page_archived) VALUES(NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
    EXPLAIN INSERT INTO public.outbox(incident_id,type,installation_id) VALUES(NULL,NULL,NULL);
    EXPLAIN UPDATE public.jobs SET status='done' WHERE false;
    EXPLAIN UPDATE public.outbox SET attempted_at=now(),sent_at=now() WHERE false;
    EXPLAIN INSERT INTO public.notification_attempts(outbox_id,recipient,attempted_at) VALUES(NULL,NULL,NULL);
    EXPLAIN UPDATE public.notification_attempts SET state=NULL,via=NULL,stage=NULL,smtp_code=NULL,reason=NULL WHERE false;
    SELECT via,stage,smtp_code,reason FROM public.notification_attempts LIMIT 0;
  `);
  const {
    rows: [project],
  } = await db.query(
    "SELECT i.project_id,original_origin FROM public.installations i JOIN public.projects p ON p.id=i.project_id WHERE i.id=$1",
    [id],
  );
  if (expectedProject && project?.project_id !== expectedProject) throw Error();
  if (
    homologation
      ? project?.original_origin !== homologation.original ||
        copy !== homologation.copy
      : !labOrigin(project?.original_origin) || project.original_origin === copy
  )
    throw Error();
}
