#!/usr/bin/env bash
set -euo pipefail
umask 077
tmp=${2:?}
[[ $1 =~ ^[a-f0-9]{64}$ && -d $tmp/services ]]
container=$1
destination=${3:?}
[[ $destination =~ ^[a-f0-9]{64}$ && $destination != "$container" ]]
cluster_id() {
  docker exec "$1" psql -XAtq -U postgres -c "SELECT system_identifier FROM pg_control_system() WHERE current_setting('server_version_num')::int/10000=17"
}
before=$(cluster_id "$container")
after=$(cluster_id "$destination")
[[ $before =~ ^[0-9]+$ && $after =~ ^[0-9]+$ && $before != "$after" ]]
service_acl() {
  docker exec -i "$1" psql -XAtq -v ON_ERROR_STOP=1 -U postgres -d "$2"
}
services_snapshot() {
  local container=$2
  docker exec -i "$container" psql -XAtq -v ON_ERROR_STOP=1 -U postgres -d "$1" < scripts/public-fingerprint.sql
  docker exec -i "$container" psql -XAtq -v ON_ERROR_STOP=1 -U postgres -d "$1" <<'SQL'
SELECT installation,origin FROM receipt_service.scope ORDER BY installation,origin;
SQL
}
services_snapshot services_check "$container" > "$tmp/before"
service_acl "$container" services_check < scripts/service-fingerprint.sql > "$tmp/source-acl"
test -s "$tmp/source-acl"
docker exec -i "$destination" psql -Xq -v ON_ERROR_STOP=1 -U postgres <<'SQL'
CREATE ROLE t_admin LOGIN;
CREATE ROLE t_ingest LOGIN;
CREATE ROLE t_worker LOGIN;
CREATE ROLE t_receipt LOGIN;
CREATE ROLE t_recorder NOLOGIN;
CREATE ROLE t_outside LOGIN;
CREATE DATABASE services_restored TEMPLATE template0;
REVOKE ALL ON DATABASE services_restored FROM PUBLIC;
GRANT CONNECT ON DATABASE services_restored TO t_admin,t_ingest,t_worker,t_receipt;
SQL
docker exec "$container" pg_dump -U postgres -Fc services_check |
  docker exec -i "$destination" pg_restore -U postgres --single-transaction --exit-on-error -d services_restored
docker exec -i "$destination" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d services_restored < scripts/check-restored-acl.sql
services_snapshot services_restored "$destination" > "$tmp/after"
cmp "$tmp/before" "$tmp/after"
# Exercise a column outside the targeted checks, without committing a change.
{
  echo 'BEGIN;'
  echo 'REVOKE UPDATE (description) ON public.projects FROM t_ingest;'
  cat scripts/service-fingerprint.sql
  echo 'ROLLBACK;'
} | service_acl "$destination" services_restored > "$tmp/missing-acl"
test -s "$tmp/missing-acl"
status=0
cmp -s "$tmp/source-acl" "$tmp/missing-acl" || status=$?
test "$status" -eq 1
service_acl "$destination" services_restored < scripts/service-fingerprint.sql > "$tmp/restored-acl"
cmp "$tmp/source-acl" "$tmp/restored-acl"
docker exec -i "$destination" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d services_restored <<'SQL'
BEGIN;
DO $$
DECLARE relation regclass; residue boolean;
BEGIN
  FOR relation IN SELECT oid::regclass FROM pg_class
    WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p')
  LOOP
    EXECUTE format('SELECT EXISTS (SELECT FROM %s t WHERE to_jsonb(t)::text ~ $1)', relation)
      INTO residue USING 'a1350000-0000-4000-8000-|(a1350000){8}|(a1350001){8}';
    IF residue THEN RAISE EXCEPTION 'Projeto excluído recuperado em %', relation; END IF;
  END LOOP;
END $$;
DO $$
BEGIN
  IF current_database() <> 'services_restored'
    OR (SELECT count(*) FROM receipt_service.scope) <> 1
    OR (SELECT count(*) FROM notification_attempts WHERE state='accepted' AND receipt_at IS NOT NULL) <> 1
    OR NOT EXISTS (
      SELECT FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner
      WHERE p.oid='receipt_service.confirm(uuid,text,uuid)'::regprocedure
        AND p.proconfig @> ARRAY['search_path=pg_catalog, pg_temp']
        AND p.prosecdef AND r.rolname='t_recorder' AND NOT r.rolcanlogin
    ) THEN RAISE EXCEPTION 'Restauração incompleta do conjunto'; END IF;
END $$;
SELECT installation,origin FROM receipt_service.scope \gset
SET LOCAL ROLE t_admin;
SELECT receipt_at FROM notification_attempts LIMIT 0;
SET LOCAL ROLE t_ingest;
INSERT INTO jobs(event_id) SELECT NULL WHERE false;
SET LOCAL ROLE t_worker;
SELECT hostname FROM incidents LIMIT 0;
SET LOCAL ROLE t_receipt;
SELECT receipt_service.confirm(:'installation', :'origin', NULL) IS FALSE AS ready \gset
\if :ready
\else
  DO $$ BEGIN RAISE EXCEPTION 'Recibo inesperado na prontidão'; END $$;
\endif
DO $$
BEGIN
  BEGIN
    UPDATE notification_attempts SET receipt_at=NULL WHERE false;
    RAISE EXCEPTION 'Coletor com escrita direta';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
ROLLBACK;
SQL
echo 'T6 conjunto restaurado em PG17 com dados, sequências, escopo e controles de acesso.'
