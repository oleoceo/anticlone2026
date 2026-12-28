#!/usr/bin/env bash
# Invoked by check.sh with the disposable restore_check database.
set -euo pipefail
umask 077
if [[ ! ${DATABASE_URL:-} =~ ^postgresql://postgres:[0-9a-f]{40}@127\.0\.0\.1:[0-9]{1,5}/restore_check$ ]]; then
  echo 'O ensaio exige o banco local descartável de scripts/check.sh.' >&2
  exit 1
fi
restore_url=$DATABASE_URL
unset DATABASE_URL POSTGRES_PASSWORD
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
expected=$(git rev-parse HEAD)
signature=scripts/lab-signature.mjs
archive="$tmp/services.tar.gz"
bash scripts/package.sh --services-local > "$archive"
bash scripts/package.sh --services-local > "$tmp/repeat.tar.gz"
cmp "$archive" "$tmp/repeat.tar.gz"
node "$signature" keygen "$tmp/private.pem" "$tmp/public.pem"
node "$signature" sign-services "$tmp/private.pem" "$expected" "$archive" "$tmp/services.sig"
reject_profile() {
  local status=0
  node "$signature" "$1" "$tmp/public.pem" "$expected" "$archive" "$2" > "$tmp/refused" 2>/dev/null || status=$?
  test "$status" -eq 1
  test ! -s "$tmp/refused"
}
for suffix in '' -diagnostic; do
  reject_profile "verify$suffix" "$tmp/services.sig"
  node "$signature" "sign$suffix" "$tmp/private.pem" "$expected" "$archive" "$tmp/other$suffix.sig"
  reject_profile verify-services "$tmp/other$suffix.sig"
done
mkdir "$tmp/services"
node "$signature" verify-services "$tmp/public.pem" "$expected" "$archive" "$tmp/services.sig" |
  tar --no-same-owner --no-same-permissions -xzf - -C "$tmp/services"
(
  cd "$tmp/services"
  grep -Fxq 'profile=services-local' BUILD
  grep -Fxq "revision=$expected" BUILD
  sha256sum --strict --quiet -c SHA256SUMS
  test ! -e dist/apps/lab
  npm ci --omit=dev --ignore-scripts --no-fund --no-audit --prefer-offline
)
docker exec "${1:?}" createdb -U postgres services_check
cat "$tmp/services"/db/0*.sql |
  docker exec -i "$1" psql -Xq -U postgres -v ON_ERROR_STOP=1 -d services_check
DATABASE_URL="${restore_url%/*}/services_check" node scripts/verify-services.mjs "$tmp/services"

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
