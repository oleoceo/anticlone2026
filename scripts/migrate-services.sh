#!/usr/bin/env bash
# Initial install from the verified services-local package. Connection via libpq.
set -euo pipefail
umask 077
if [[ $# != 1 || ! -d $1 ]]; then
  echo 'Uso: migrate-services.sh DIRETÓRIO_DB' >&2
  exit 2
fi
if [[ -z ${PGHOST:-} || $PGHOST == *,* || ! ${PGPORT:-} =~ ^[1-9][0-9]{0,4}$ ||
      -z ${PGUSER:-} || -z ${PGDATABASE:-} || -n ${PGHOSTADDR:-} || -n ${PGSERVICE:-} ]]; then
  echo 'Destino explícito obrigatório: PGHOST, PGPORT, PGUSER e PGDATABASE, sem PGHOSTADDR ou PGSERVICE.' >&2
  exit 2
fi
unset PGSERVICEFILE PGOPTIONS
db=$(cd -- "$1" && pwd -P)
files=("$db"/{001..032}.sql)
numbered=("$db"/[0-9]*.sql)
if (( ${#numbered[@]} != ${#files[@]} )); then
  echo 'Esperadas apenas as migrações numeradas de 001 a 032.' >&2
  exit 1
fi
sql=$(mktemp)
trap 'rm -f -- "$sql"' EXIT
cat > "$sql" <<'SQL'
SET LOCAL search_path = pg_catalog, public;
DO $check$
BEGIN
  IF current_setting('server_version_num')::int / 10000 <> 17 THEN
    RAISE EXCEPTION 'PostgreSQL 17 obrigatório';
  END IF;
  IF current_database() IN ('postgres','template0','template1')
     OR EXISTS (SELECT FROM pg_database WHERE datname=current_database() AND datistemplate) THEN
    RAISE EXCEPTION 'Use banco dedicado';
  END IF;
  IF NOT pg_try_advisory_xact_lock(247, 32) THEN
    RAISE EXCEPTION 'Instalação concorrente';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_namespace WHERE nspname='public')
     OR EXISTS (SELECT FROM pg_namespace WHERE nspname NOT IN ('public','information_schema') AND nspname !~ '^pg_')
     OR EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace)
     OR EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace)
     OR EXISTS (SELECT FROM pg_type WHERE typnamespace='public'::regnamespace)
     OR EXISTS (SELECT FROM pg_largeobject_metadata)
     OR EXISTS (SELECT FROM pg_extension WHERE extname <> 'plpgsql')
     OR EXISTS (SELECT FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type='client backend') THEN
    RAISE EXCEPTION 'Banco ocupado ou não vazio';
  END IF;
END
$check$;
SQL

# Strip only the exact outer transaction of each known file. EXECUTE keeps
# embedded PL/pgSQL intact and prevents an inner COMMIT or psql meta-command.
for file in "${files[@]}"; do
  if [[ ! -f $file || -L $file || ! -s $file ]]; then
    echo "Migração ausente ou inválida: ${file##*/}" >&2
    exit 1
  fi
  awk '
    /\$migration\$|\$body247\$/ { exit 1 }
    !/^[[:space:]]*(--|$)/ && $0 != "BEGIN;" && $0 != "COMMIT;" { content = 1 }
    NR == 1 { wrapped = ($0 == "BEGIN;"); print "DO $migration$ BEGIN EXECUTE $body247$" }
    NR > 1 && !(wrapped && NR == 2) { print previous }
    { previous = $0 }
    END {
      if (!content || (wrapped && (NR < 3 || previous != "COMMIT;"))) exit 1
      if (!wrapped) print previous
      print "$body247$; END $migration$;"
    }
  ' "$file" >> "$sql"
done
cat >> "$sql" <<'SQL'
DO $check$
BEGIN
  IF NOT EXISTS (SELECT FROM public.recovery_generation WHERE singleton AND generation IS NOT NULL)
     OR to_regclass('public.installation_https') IS NULL THEN
    RAISE EXCEPTION 'Instalação incompleta';
  END IF;
END
$check$;
SQL
psql -Xqw --single-transaction -v ON_ERROR_STOP=1 -f "$sql"
