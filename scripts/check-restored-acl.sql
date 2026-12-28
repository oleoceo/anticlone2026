-- T6: inspect the restored cluster without invoking the definer or writing fixtures.
BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog, pg_temp;
DO $$
DECLARE
  services CONSTANT name[] := ARRAY['t_admin','t_ingest','t_worker','t_receipt'];
  principal name;
  r pg_roles%ROWTYPE;
  confirm_id oid;
BEGIN
  IF current_database() <> 'services_restored' OR current_user <> 'postgres'
     OR current_setting('server_version_num')::integer / 10000 <> 17 THEN
    RAISE EXCEPTION 'Destino de recuperação incorreto';
  END IF;

  -- A database ACL is local to the destination. Reject extra grantees too.
  IF EXISTS (
    SELECT FROM pg_database d,
      LATERAL aclexplode(coalesce(d.datacl, acldefault('d', d.datdba))) a
    WHERE d.datname = current_database() AND a.grantee <> d.datdba
      AND (a.grantee = 0 OR a.is_grantable OR a.privilege_type <> 'CONNECT'
           OR NOT EXISTS (SELECT FROM pg_roles WHERE oid = a.grantee AND rolname = ANY(services)))
  ) THEN
    RAISE EXCEPTION 'ACL do banco restaurado excessiva';
  END IF;

  confirm_id := 'receipt_service.confirm(uuid,text,uuid)'::regprocedure;
  IF NOT EXISTS (
    SELECT FROM pg_proc p WHERE p.oid = confirm_id
      AND p.proowner = 't_recorder'::regrole AND p.prosecdef
      AND p.proconfig @> ARRAY['search_path=pg_catalog, pg_temp']
  ) OR EXISTS (
    SELECT FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    WHERE p.oid = confirm_id AND a.grantee <> p.proowner
      AND (a.grantee <> 't_receipt'::regrole OR a.is_grantable)
  ) THEN
    RAISE EXCEPTION 'Proprietário ou acesso à confirmação incorreto';
  END IF;

  FOREACH principal IN ARRAY (services || ARRAY['t_recorder','t_outside']::name[]) LOOP
    SELECT * INTO STRICT r FROM pg_roles WHERE rolname = principal;
    IF r.rolcanlogin <> (principal <> 't_recorder') OR r.rolsuper OR r.rolcreatedb
       OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls
       OR EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid OR roleid = r.oid) THEN
      RAISE EXCEPTION 'Atributos ou associação de papel incorretos para %', principal;
    END IF;

    IF has_database_privilege(r.oid, current_database(), 'CONNECT') <> (principal = ANY(services))
       OR has_database_privilege(r.oid, current_database(), 'CREATE,TEMP')
       OR NOT has_schema_privilege(r.oid, 'public', 'USAGE')
       OR has_schema_privilege(r.oid, 'public', 'CREATE')
       OR has_schema_privilege(r.oid, 'receipt_service', 'CREATE')
       OR has_schema_privilege(r.oid, 'receipt_service', 'USAGE') <> (principal IN ('t_receipt','t_recorder'))
       OR has_function_privilege(r.oid, confirm_id, 'EXECUTE') <> (principal IN ('t_receipt','t_recorder'))
       OR (principal = 't_recorder' AND NOT has_table_privilege(r.oid, 'receipt_service.scope', 'SELECT'))
       OR has_any_column_privilege(r.oid, 'receipt_service.scope', 'SELECT') <> (principal = 't_recorder')
       OR has_column_privilege(r.oid, 'public.notification_attempts', 'receipt_at', 'UPDATE') <> (principal = 't_recorder')
       OR has_column_privilege(r.oid, 'public.notification_attempts', 'token', 'SELECT') <> (principal IN ('t_worker','t_recorder'))
       OR has_column_privilege(r.oid, 'public.observations', 'payload', 'SELECT') <> (principal IN ('t_admin','t_ingest','t_worker','t_recorder'))
       OR has_table_privilege(r.oid, 'public.recovery_generation', 'SELECT') <> (principal = ANY(services)) THEN
      RAISE EXCEPTION 'Privilégios efetivos incorretos para %', principal;
    END IF;

    IF EXISTS (
      SELECT FROM pg_class c
      WHERE c.relnamespace IN ('public'::regnamespace, 'receipt_service'::regnamespace)
        AND CASE WHEN c.relkind = 'S' THEN has_sequence_privilege(r.oid, c.oid, 'SELECT,UPDATE,USAGE') ELSE false END
    ) THEN
      RAISE EXCEPTION 'Acesso direto a sequência para %', principal;
    END IF;

    -- Column grants can bypass a negative table-level check.
    IF EXISTS (
      SELECT FROM pg_class c
      WHERE c.relnamespace IN ('public'::regnamespace, 'receipt_service'::regnamespace)
        AND c.relkind IN ('r','p','v','m','f')
        AND (has_table_privilege(r.oid, c.oid, 'TRUNCATE,TRIGGER,MAINTAIN')
          OR (principal = 't_outside' AND has_any_column_privilege(r.oid, c.oid, 'SELECT'))
          OR (principal = 't_receipt' AND c.oid = 'public.notification_attempts'::regclass
              AND has_any_column_privilege(r.oid, c.oid, 'SELECT'))
          OR ((principal IN ('t_outside','t_receipt','t_recorder') OR c.relnamespace = 'receipt_service'::regnamespace)
              AND (has_table_privilege(r.oid, c.oid, 'DELETE')
                OR has_any_column_privilege(r.oid, c.oid, 'INSERT,REFERENCES')
                OR EXISTS (
                  SELECT FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
                    AND has_column_privilege(r.oid, c.oid, a.attnum, 'UPDATE')
                    AND NOT (principal = 't_recorder' AND c.oid = 'public.notification_attempts'::regclass
                             AND a.attname = 'receipt_at')
                ))))
    ) THEN
      RAISE EXCEPTION 'Acesso direto excessivo para %', principal;
    END IF;
  END LOOP;

  IF NOT has_column_privilege('t_admin', 'public.projects', 'name', 'UPDATE')
     OR NOT has_column_privilege('t_ingest', 'public.jobs', 'event_id', 'INSERT')
     OR NOT has_column_privilege('t_ingest', 'public.active_session_links', 'expires_at', 'UPDATE')
     OR NOT has_table_privilege('t_ingest', 'public.execution_attempts', 'DELETE')
     OR NOT has_column_privilege('t_worker', 'public.jobs', 'status', 'UPDATE')
     OR NOT has_column_privilege('t_worker', 'public.incidents', 'hostname', 'INSERT') THEN
    RAISE EXCEPTION 'Permissões operacionais ausentes';
  END IF;
END $$;
ROLLBACK;
