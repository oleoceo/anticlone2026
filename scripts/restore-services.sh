#!/usr/bin/env bash
set -euo pipefail
umask 077
tmp=${2:?}
[[ $1 =~ ^[a-f0-9]{64}$ && -d $tmp/services ]]
# The verifier has stopped all writers. Keep the cluster roles, restore the
# schema, owners and grants from the archive without replaying service-grants.
container=$1
services_snapshot() {
  docker exec -i "$container" psql -XAtq -v ON_ERROR_STOP=1 -U postgres -d "$1" < scripts/public-fingerprint.sql
  docker exec -i "$container" psql -XAtq -v ON_ERROR_STOP=1 -U postgres -d "$1" <<'SQL'
SELECT installation,origin FROM receipt_service.scope ORDER BY installation,origin;
SQL
}
services_snapshot services_check > "$tmp/before"
docker exec "$container" createdb -U postgres -T template0 services_restored
docker exec "$container" pg_dump -U postgres -Fc services_check |
  docker exec -i "$container" pg_restore -U postgres --single-transaction --exit-on-error -d services_restored
services_snapshot services_restored > "$tmp/after"
cmp "$tmp/before" "$tmp/after"
docker exec -i "$container" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d services_restored <<'SQL'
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
