-- T6 only. Dedicated disposable database and pre-created test logins.
BEGIN;
CREATE ROLE t_recorder NOLOGIN;
GRANT SELECT ON recovery_generation TO t_admin,t_ingest,t_worker,t_receipt;
GRANT SELECT ON projects,installations,observations,jobs,incidents,outbox,
  incident_evidence,pages,authorized_origins,authorized_paths,distribution_history,
  endpoint_history,policy_history,
  page_pause_history,page_ctas,cta_history,execution_attempts,execution_events TO t_admin;
GRANT SELECT(outbox_id,recipient,attempted_at,state,receipt_at,via,stage,smtp_code,reason) ON notification_attempts TO t_admin;
GRANT SELECT(project_id,installation_id,origin,session_hash,expires_at) ON active_session_links TO t_admin;
GRANT INSERT,UPDATE ON projects,installations TO t_admin;
GRANT SELECT,INSERT,UPDATE ON installation_https TO t_admin;
GRANT INSERT,UPDATE ON pages TO t_admin;
GRANT INSERT ON policy_history,page_ctas,cta_history,page_pause_history,distribution_history,endpoint_history TO t_admin;
GRANT INSERT,DELETE ON authorized_origins,authorized_paths TO t_admin;

GRANT SELECT(id,original_origin) ON projects TO t_ingest,t_worker,t_receipt;
GRANT SELECT(id,project_id) ON installations TO t_ingest,t_worker,t_receipt;
-- FOR SHARE needs UPDATE on at least one column of the locked relation.
GRANT UPDATE(description) ON projects TO t_ingest,t_worker;
GRANT UPDATE(name) ON installations TO t_ingest;
GRANT SELECT(archived) ON projects TO t_ingest;
GRANT SELECT(installation_id,source,event_id,payload) ON observations TO t_ingest,t_worker,t_recorder;
GRANT SELECT(session_hash),INSERT(installation_id,source,event_id,payload,session_hash),
  UPDATE(session_hash) ON observations TO t_ingest;
GRANT SELECT(installation_id,source,event_id),INSERT(installation_id,source,event_id) ON jobs TO t_ingest;
GRANT SELECT,INSERT,UPDATE(expires_at),DELETE ON active_session_links TO t_ingest;
GRANT SELECT(project_id,installation_id,origin,session_hash,expires_at),DELETE ON execution_attempts TO t_ingest;

GRANT SELECT(id,project_id) ON incidents TO t_worker,t_recorder;
GRANT SELECT(incident_id,installation_id,source,event_id) ON incident_evidence TO t_worker,t_recorder;
GRANT SELECT(id,incident_id,installation_id,type,attempted_at,sent_at) ON outbox TO t_worker,t_recorder;
GRANT SELECT(outbox_id,token,recipient,state,receipt_at) ON notification_attempts TO t_worker,t_recorder;
GRANT UPDATE(receipt_at) ON notification_attempts TO t_recorder;

GRANT SELECT(name,alerts_paused,archived) ON projects TO t_worker;
GRANT SELECT(id,installation_id,source,event_id,status,available_at),UPDATE(status) ON jobs TO t_worker;
GRANT SELECT(id,project_id,path,first_served_at,archived) ON pages TO t_worker;
GRANT SELECT(project_id,origin) ON authorized_origins TO t_worker;
GRANT SELECT(project_id,origin,path) ON authorized_paths TO t_worker;
GRANT SELECT(hostname,closed_at,alert_suppressed),INSERT(project_id,hostname,alert_suppressed),UPDATE(hostname) ON incidents TO t_worker;
GRANT INSERT(project_id,incident_id,installation_id,source,event_id,page_checked_at,page_id,page_served,page_archived) ON incident_evidence TO t_worker;
GRANT SELECT(created_at),INSERT(incident_id,type,installation_id),UPDATE(attempted_at,sent_at) ON outbox TO t_worker;
GRANT SELECT(via,stage,smtp_code,reason),INSERT(outbox_id,recipient,attempted_at),
  UPDATE(state,via,stage,smtp_code,reason) ON notification_attempts TO t_worker;
GRANT SELECT(id,project_id) ON installations TO t_recorder;
CREATE SCHEMA receipt_service;
CREATE TABLE receipt_service.scope (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  installation uuid NOT NULL, origin text NOT NULL
);
GRANT USAGE ON SCHEMA receipt_service TO t_recorder,t_receipt;
GRANT SELECT ON receipt_service.scope TO t_recorder;
GRANT CREATE ON SCHEMA receipt_service TO t_recorder;
CREATE FUNCTION receipt_service.confirm(expected uuid, copy text, proof uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM receipt_service.scope WHERE installation=expected AND origin=copy)
    THEN RAISE EXCEPTION 'Invalid scope'; END IF;
  IF proof IS NULL THEN
    PERFORM o.payload,o.installation_id,o.source,o.event_id,e.incident_id,e.installation_id,e.source,e.event_id
      FROM public.observations o, public.incident_evidence e LIMIT 0;
    PERFORM i.id,i.project_id,s.id,s.project_id,q.id,q.incident_id,q.installation_id,q.type,q.attempted_at,q.sent_at
      FROM public.incidents i, public.installations s, public.outbox q LIMIT 0;
    PERFORM outbox_id,token,recipient,state,receipt_at FROM public.notification_attempts LIMIT 0;
    IF NOT has_column_privilege('public.notification_attempts','receipt_at','UPDATE')
      THEN RAISE EXCEPTION 'Receipt update unavailable'; END IF;
    RETURN false;
  END IF;
  UPDATE public.notification_attempts t SET receipt_at=statement_timestamp()
  FROM public.outbox q JOIN public.incidents i ON i.id=q.incident_id
  JOIN public.installations s ON s.id=q.installation_id AND s.project_id=i.project_id
  WHERE t.outbox_id=q.id AND q.type='initial' AND q.installation_id=expected
    AND q.attempted_at IS NOT NULL AND q.sent_at IS NULL AND t.token=proof
    AND t.state IN ('pending','uncertain') AND t.receipt_at IS NULL AND t.recipient='owner@example.test'
    AND (SELECT bool_and((o.payload->>'origin') IS NOT DISTINCT FROM copy)
      FROM public.incident_evidence e JOIN public.observations o USING(installation_id,source,event_id)
      WHERE e.incident_id=q.incident_id AND e.installation_id=expected);
  RETURN FOUND;
END;
$$;
ALTER FUNCTION receipt_service.confirm(uuid,text,uuid) OWNER TO t_recorder;
REVOKE CREATE ON SCHEMA receipt_service FROM t_recorder;
REVOKE ALL ON FUNCTION receipt_service.confirm(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION receipt_service.confirm(uuid,text,uuid) TO t_receipt;
COMMIT;
