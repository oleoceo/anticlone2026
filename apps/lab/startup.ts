import type { Pool } from "pg";

// Keep projections aligned with the lab migrations. No application rows are read.
export async function assertLabSchema(
  db: Pool,
  profile: "lab" | "admin" = "lab",
) {
  await db.query(`
    SELECT project_id,installation_id,origin,session_hash,expires_at FROM public.active_session_links LIMIT 0;
    SELECT id,project_id,origin FROM public.authorized_origins LIMIT 0;
    SELECT id,project_id,origin,path FROM public.authorized_paths LIMIT 0;
    SELECT seq,cta_id,revision,changed_at,name,destination FROM public.cta_history LIMIT 0;
    SELECT id,project_id,installation_id,revision,changed_at,previous_bootstrap,previous_legacy,current_bootstrap,current_legacy FROM public.distribution_history LIMIT 0;
    SELECT id,project_id,installation_id,revision,changed_at,previous_mode,previous_runtime,previous_legacy,current_mode,current_runtime,current_legacy FROM public.endpoint_history LIMIT 0;
    SELECT attempt_id,project_id,installation_id,origin,session_hash,page_id,path,original,action,category,cta,destination,page_revision,cta_revision,policy_revision,percentage_revision,eligible,selected,percentage,evaluated_at,expires_at,recorded_at FROM public.execution_attempts LIMIT 0;
    SELECT attempt_id,ordinal,kind,occurred_at,status,recorded_at FROM public.execution_events LIMIT 0;
    SELECT project_id,incident_id,installation_id,source,event_id,page_checked_at,page_id,page_served,page_archived FROM public.incident_evidence LIMIT 0;
    SELECT id,project_id,hostname,opened_at,closed_at,alert_suppressed FROM public.incidents LIMIT 0;
    SELECT id,project_id,request_id,name,bootstrap_route,legacy_route,distribution_revision,endpoint_mode,runtime_endpoint,legacy_endpoint,endpoint_revision FROM public.installations LIMIT 0;
    SELECT id,installation_id,source,event_id,status,available_at,lease_token,lease_until,attempts,max_attempts FROM public.jobs LIMIT 0;
    SELECT outbox_id,recipient,attempted_at,state,receipt_at,via,stage,smtp_code,reason FROM public.notification_attempts LIMIT 0;
    SELECT installation_id,source,event_id,payload,received_at,session_hash FROM public.observations LIMIT 0;
    SELECT id,incident_id,type,created_at,sent_at,installation_id,attempted_at,required_suppression FROM public.outbox LIMIT 0;
    SELECT id,project_id,page_id,source FROM public.page_ctas LIMIT 0;
    SELECT id,project_id,page_id,revision,paused,changed_at FROM public.page_pause_history LIMIT 0;
    SELECT id,project_id,path,first_served_at,last_served_at,name,revision,archived,paused,cta_checked_at,cta_counts FROM public.pages LIMIT 0;
    SELECT id,project_id,revision,changed_at,page_enabled,page_paused,page_destination,conversion_enabled,conversion_paused,conversion_destination FROM public.policy_history LIMIT 0;
    SELECT id,original_origin,name,description,revision,ticket_cents,conversion_bps,alerts_paused,archived,percentage_revision,protection_rates,policy_revision,policies_saved FROM public.projects LIMIT 0;
    SELECT project_id,installation_id,revision,first_url,second_url,shared,main_target,extra_target FROM public.installation_https LIMIT 0;
    EXPLAIN INSERT INTO public.installation_https(project_id,installation_id,first_url,second_url,shared,main_target,extra_target) VALUES(NULL,NULL,NULL,NULL,NULL,NULL,NULL);
    EXPLAIN UPDATE public.installation_https SET revision=NULL,first_url=NULL,second_url=NULL,shared=NULL,main_target=NULL,extra_target=NULL WHERE false;
    SELECT singleton,generation FROM public.recovery_generation LIMIT 0;
  `);
  if (profile === "lab")
    await db.query(`
    SELECT lookup_hash FROM public.active_session_links LIMIT 0;
    SELECT token FROM public.notification_attempts LIMIT 0;
  `);
  await assertRecoverySchema(db);
}

export async function assertRecoverySchema(db: Pool) {
  const result = await db.query(`
    SELECT FROM public.recovery_generation
    WHERE singleton AND generation IS NOT NULL AND NOT EXISTS (
      -- pg_trigger.tgtype: AFTER INSERT ROW (4 + 1), AFTER DELETE STATEMENT (8).
      SELECT FROM (VALUES
        ('public.observations'::regclass, 'observation_insert',
          5, 'public.enqueue_observation()'::regprocedure, NULL::name),
        ('public.projects'::regclass, 'project_recovery_generation',
          8, 'public.rotate_recovery_generation()'::regprocedure, 'deleted_rows'::name),
        ('public.pages'::regclass, 'page_recovery_generation',
          8, 'public.rotate_recovery_generation()'::regprocedure, 'deleted_rows'::name)
      ) AS required(rel, trigger_name, kind, handler, old_rows)
      WHERE NOT EXISTS (
        SELECT FROM pg_catalog.pg_trigger
        WHERE NOT tgisinternal AND tgrelid = required.rel AND tgname = required.trigger_name
          AND tgenabled IN ('O','A')
          AND tgconstraint = 0 AND NOT tgdeferrable AND NOT tginitdeferred
          AND tgtype = required.kind AND tgfoid = required.handler
          AND tgoldtable IS NOT DISTINCT FROM required.old_rows
          AND tgqual IS NULL AND tgnargs = 0 AND tgnewtable IS NULL
      )
    )
  `);
  if (result.rowCount !== 1) throw new Error("Esquema indisponível");
}
