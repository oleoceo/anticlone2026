#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
container=
cleanup() {
  rm -rf -- "$tmp"
  if [[ -n $container ]]; then docker stop -t 5 "$container" >/dev/null; fi
}
trap cleanup EXIT
export POSTGRES_PASSWORD
POSTGRES_PASSWORD=$(openssl rand -hex 24)
container=$(docker run -d --rm --label anticlone.t6=synthetic -e POSTGRES_PASSWORD -p 127.0.0.1::5432 postgres:17-alpine)
export PGHOST=127.0.0.1 PGUSER=postgres PGDATABASE=postgres PGCONNECT_TIMEOUT=3
export PGPORT PGPASSFILE="$tmp/pgpass"
PGPORT=$(docker port "$container" 5432/tcp | cut -d: -f2)
[[ $PGPORT =~ ^[0-9]+$ ]]
printf '127.0.0.1:%s:*:postgres:%s\n' "$PGPORT" "$POSTGRES_PASSWORD" > "$PGPASSFILE"
unset POSTGRES_PASSWORD PGSERVICE PGPASSWORD PGHOSTADDR
for attempt in {1..60}; do
  if pg_isready -q; then break; fi
  sleep 1
done
query() { psql -XAtqw -v ON_ERROR_STOP=1 -c "$1"; }
refuse() {
  if bash scripts/migrate-services.sh "$@" >"$tmp/log" 2>&1; then
    echo 'Instalação indevidamente aceita' >&2
    exit 1
  fi
}
empty() {
  [[ $(query "SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace") == 0 ]]
  [[ $(query "SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace") == 0 ]]
}
[[ $(query "SELECT current_setting('server_version_num')::int/10000") == 17 ]]
refuse db
grep -q 'Use banco dedicado' "$tmp/log"
query 'CREATE DATABASE migrate_check TEMPLATE template0'
export PGDATABASE=migrate_check
refuse
refuse db extra
for key in PGHOST PGPORT PGUSER PGDATABASE; do
  (unset "$key"; refuse db)
  grep -q 'Destino explícito' "$tmp/log"
done
PGHOSTADDR=127.0.0.1 refuse db
grep -q 'Destino explícito' "$tmp/log"
query 'SELECT lo_create(12345)' >/dev/null
refuse db
grep -q 'Banco ocupado' "$tmp/log"
query 'SELECT lo_unlink(12345)' >/dev/null
mkdir "$tmp/db"
cp db/{001..031}.sql "$tmp/db/"
refuse "$tmp/db"
cp db/032.sql "$tmp/db/"
cp db/032.sql "$tmp/db/033.sql"
refuse "$tmp/db"
rm "$tmp/db/033.sql"
printf '%s\n' '-- missing migration' > "$tmp/db/017.sql"
refuse "$tmp/db"
cp db/017.sql "$tmp/db/"
empty
query 'CREATE SCHEMA occupied'
refuse db
query 'DROP SCHEMA occupied'
query 'CREATE TABLE public.marker(id integer)'
refuse db
query 'DROP TABLE public.marker'
coproc HOLDER { psql -XAtqw -v ON_ERROR_STOP=1; }
holder_pid=$HOLDER_PID
printf '%s\n' 'BEGIN; SELECT pg_try_advisory_xact_lock(247,32);' >&"${HOLDER[1]}"
read -r -t 10 locked <&"${HOLDER[0]}"
[[ $locked == t ]]
refuse db
grep -q 'Instalação concorrente' "$tmp/log"
printf '%s\n' 'ROLLBACK; SELECT 1;' >&"${HOLDER[1]}"
read -r -t 10 released <&"${HOLDER[0]}"
[[ $released == 1 ]]
refuse db
grep -q 'Banco ocupado' "$tmp/log"
printf '%s\n' '\q' >&"${HOLDER[1]}"
wait "$holder_pid"
sed -i '/^COMMIT;$/i SELECT 1/0;' "$tmp/db/032.sql"
refuse "$tmp/db"
grep -q 'division by zero' "$tmp/log"
empty
bash scripts/migrate-services.sh db
generation=$(query 'SELECT generation FROM recovery_generation WHERE singleton')
[[ -n $generation ]]
[[ $(query 'SELECT count(*) FROM installation_https') == 0 ]]
[[ $(query 'SELECT count(*) FROM projects') == 0 ]]
refuse db
grep -q 'Banco ocupado' "$tmp/log"
[[ $(query 'SELECT generation FROM recovery_generation') == "$generation" ]]
echo 'PG17: instalação, exclusividade, rollback e recusa de repetição aprovados.'
