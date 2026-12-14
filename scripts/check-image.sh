#!/usr/bin/env bash
# Only called with the freshly verified, production-dependencies-only lab tree.
set -euo pipefail
umask 077
export LC_ALL=C
cd "$(dirname "$0")/.."
runtime=${1:?}
diagnostic=${2:?}
older=${3:?}
restored=${4:?}
[[ $restored =~ ^[0-9a-f]{64}$ && $older == /* ]]
[[ $(docker inspect --type=container -f '{{index .Config.Labels "anticlone.t6"}}' "$restored") == synthetic ]]
[[ $diagnostic == /* ]]
grep -Fxq 'profile=diagnostic' "$diagnostic/BUILD"
grep -Fxq "node=$(node -v)" "$diagnostic/BUILD"
(cd "$diagnostic" && sha256sum --strict --quiet -c SHA256SUMS)
[[ $runtime == /* && $(uname -sm) == 'Linux x86_64' ]]
grep -Fxq 'profile=lab' "$runtime/BUILD"
grep -Fxq "node=$(node -v)" "$runtime/BUILD"
(cd "$runtime" && sha256sum --strict --quiet -c SHA256SUMS)
tmp=$(mktemp -d)
tag=anticlone-lab-check:$(openssl rand -hex 12)
diagnostic_tag=anticlone-diagnostic-check:$(openssl rand -hex 12)
older_tag=anticlone-older-check:$(openssl rand -hex 12)
app=
pg=
cleanup() {
  if [[ -s $tmp/probe ]]; then
    docker rm -fv "$(cat "$tmp/probe")" >/dev/null 2>&1 || true
  fi
  if [[ -n ${app:-} ]]; then docker rm -fv "$app" >/dev/null || true; fi
  if [[ -n ${pg:-} ]]; then docker stop -t 5 "$pg" >/dev/null || docker rm -fv "$pg" >/dev/null || true; fi
  if [[ -f $tmp/diagnostic ]]; then docker image rm "$diagnostic_tag" >/dev/null || true; fi
  if [[ -f $tmp/older ]]; then docker image rm "$older_tag" >/dev/null || true; fi
  if [[ -f $tmp/image ]]; then docker image rm "$tag" >/dev/null || true; fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP
fs=$tmp/context/rootfs
mkdir -p "$fs"/{bin,lib64,lib/x86_64-linux-gnu,app/.local}
cp scripts/lab.Dockerfile "$tmp/context/Dockerfile"
cp -RP "$runtime"/{BUILD,package.json,dist,node_modules} "$fs/app/"
# Official Linux x64 Node 24 binary and its local glibc runtime only.
binary=$(node -p 'process.execPath')
install -m 0555 "$binary" "$fs/bin/node"
install -m 0555 /lib64/ld-linux-x86-64.so.2 "$fs/lib64/"
ldd "$binary" >"$tmp/libs"
while read -r name arrow file _; do
  [[ $arrow == '=>' ]] || continue
  [[ $name =~ ^lib[a-zA-Z0-9.+_-]+$ && $file == /* ]]
  install -m 0555 "$file" "$fs/lib/x86_64-linux-gnu/$name"
done <"$tmp/libs"
chmod -R a+rX "$fs"
docker build --network=none --quiet --iidfile "$tmp/image" -t "$tag" "$tmp/context"
image=$(cat "$tmp/image")
diagnostic_limits=(--read-only --cap-drop=ALL --security-opt=no-new-privileges --pids-limit=128)
limits=("${diagnostic_limits[@]}"
  --tmpfs /app/.local:rw,noexec,nosuid,nodev,size=1m,uid=10001,gid=10001,mode=0700)
docker run --cidfile "$tmp/probe" --rm -i --network none "${limits[@]}" "$image" --input-type=module <scripts/verify-image.mjs >"$tmp/lab-result"
grep -Fx "Imagem local verificada." "$tmp/lab-result"

# Build from the separately authenticated diagnostic package, without npm.
node --test scripts/diagnostic-{deps,tree}.test.mjs
build_diagnostic() {
local diagnostic=$1 profile=$2 diagnostic_tag=$3
local diag=$tmp/$profile-context/rootfs expected_packages expected_tree diagnostic_image
grep -Fxq 'profile=diagnostic' "$diagnostic/BUILD"
grep -Fxq "node=$(node -v)" "$diagnostic/BUILD"
(cd "$diagnostic" && sha256sum --strict --quiet -c SHA256SUMS)
mkdir -p "$diag/app"
cp -RP "$fs"/{bin,lib,lib64} "$diag/"
cp -RP "$diagnostic"/{BUILD,package.json,dist,node_modules} "$diag/app/"
(
  cd "$diag/app"
  find BUILD dist node_modules package.json -type f -print0 |
    sort -z | xargs -0 sha256sum > "$tmp/context-files"
  grep -vE '^[0-9a-f]{64}  package-lock\.json$' "$diagnostic/SHA256SUMS" > "$tmp/signed-files"
  cmp "$tmp/signed-files" "$tmp/context-files"
)
expected_packages=$(node --input-type=module - "$diagnostic/package-lock.json" <<'JS'
import { readFileSync } from "node:fs";
import { expectedPackages } from "./scripts/diagnostic-deps.mjs";
const lock=JSON.parse(readFileSync(process.argv[2],"utf8"));
const expected=expectedPackages(lock);
if(Object.keys(lock.packages).length!==Object.keys(expected).length+1) throw Error("Lock excedente");
console.log(JSON.stringify(expected));
JS
)
chmod -R a+rX "$diag"
expected_tree=$(node --input-type=module - "$diag/app" <<'JS'
import { treeDigest } from "./scripts/diagnostic-tree.mjs";
console.log(treeDigest(process.argv[2]));
JS
)
docker build --network=none --quiet --iidfile "$tmp/$profile" -t "$diagnostic_tag" -f scripts/diagnostic.Dockerfile "$tmp/$profile-context"
diagnostic_image=$(cat "$tmp/$profile")
rm -f "$tmp/probe"
cat scripts/diagnostic-tree.mjs scripts/verify-image.mjs |
  docker run --cidfile "$tmp/probe" --rm -i --network none "${diagnostic_limits[@]}" "$diagnostic_image" --input-type=module - diagnostic "$expected_packages" "$expected_tree" >"$tmp/diagnostic-result"
grep -Fx "Imagem local verificada." "$tmp/diagnostic-result"
grep -E "^T6: dependências do diagnóstico conferidas: [1-9][0-9]*$" "$tmp/diagnostic-result"

}
build_diagnostic "$diagnostic" diagnostic "$diagnostic_tag"
build_diagnostic "$older" older "$older_tag"
diagnostic_image=$(cat "$tmp/diagnostic")
older_image=$(cat "$tmp/older")
[[ $diagnostic_image != "$older_image" ]]

# Reuse the restored T6 database in its private loopback namespace.
restored_sql() {
  docker exec -i "$restored" psql -XAtq -U postgres -d restore_check -v ON_ERROR_STOP=1
}
state() {
  restored_sql < scripts/diagnostic-state.sql
}
reader_password=$(openssl rand -hex 20)
restored_sql <<SQL
CREATE ROLE rollback_reader LOGIN PASSWORD '$reader_password' CONNECTION LIMIT 2;
GRANT USAGE ON SCHEMA public TO rollback_reader;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM rollback_reader;
GRANT SELECT(singleton,generation) ON public.recovery_generation TO rollback_reader;
GRANT SELECT(installation_id,source,event_id,received_at) ON public.observations TO rollback_reader;
GRANT SELECT(installation_id,source,event_id,status) ON public.jobs TO rollback_reader;
SQL
baseline=$(state)
[[ $baseline =~ ^[0-9a-f]{64}$ ]]
run_phase() {
  local phase=$1 selected=$2 connections snapshot
  app=$(DATABASE_URL="postgresql://rollback_reader:$reader_password@127.0.0.1:5432/restore_check" \
    docker run -d --network "container:$restored" "${diagnostic_limits[@]}" -e DATABASE_URL "$selected")
  docker exec -i "$app" /bin/node --input-type=module - ready <scripts/verify-diagnostic.mjs
  connections=$(echo "SELECT count(*) FROM pg_stat_activity WHERE datname='restore_check' AND usename='rollback_reader'" | restored_sql)
  [[ $connections == 1 || $connections == 2 ]]
  docker stop -t 10 "$app" >/dev/null
  [[ $(docker inspect -f '{{.State.ExitCode}}' "$app") == 0 ]]
  docker rm -v "$app" >/dev/null
  app=
  connections=$(echo "SELECT count(*) FROM pg_stat_activity WHERE usename='rollback_reader'" | restored_sql)
  [[ $connections == 0 ]]
  snapshot=$(state)
  [[ $snapshot == "$baseline" ]]
  echo "T6: diagnóstico $phase encerrado sem conexões, dados e sequências preservados."
}
run_phase atual "$diagnostic_image"
run_phase anterior "$older_image"
run_phase retomado "$diagnostic_image"
unset reader_password

# Separate loopback namespace with only this test's PostgreSQL and lab.
export POSTGRES_PASSWORD="$(openssl rand -hex 20)"
pg=$(docker run --rm -d --network none -e POSTGRES_PASSWORD postgres:17-alpine)
ready=0
for i in {1..60}; do
  if docker exec "$pg" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then ready=1; break; fi
  sleep 1
done
if (( ! ready )); then echo 'PG17 indisponível após 60 tentativas.' >&2; exit 1; fi
sql() {
  docker exec -i "$pg" psql -Xq -U postgres -v ON_ERROR_STOP=1
}
# Negative controls live in the separate scratch cluster, never in the restore.
echo 'CREATE DATABASE restore_check' | sql
control_sql() {
  docker exec -i "$pg" psql -XAtq -U postgres -d restore_check -v ON_ERROR_STOP=1
}
control_sql <<'SQL'
CREATE TABLE public.projects(id integer);
INSERT INTO public.projects VALUES (1);
CREATE TABLE public.recovery_generation(singleton boolean, generation uuid);
INSERT INTO public.recovery_generation VALUES (true, gen_random_uuid());
CREATE SEQUENCE public.sample;
SQL
original=$(control_sql <scripts/diagnostic-state.sql)
echo 'UPDATE public.projects SET id=2' | control_sql
changed=$(control_sql <scripts/diagnostic-state.sql)
[[ $original =~ ^[0-9a-f]{64}$ && $changed != "$original" ]]
# The first nextval changes is_called even though last_value stays at 1.
echo "SELECT nextval('public.sample')" | control_sql >/dev/null
advanced=$(control_sql <scripts/diagnostic-state.sql)
[[ $advanced =~ ^[0-9a-f]{64}$ && $advanced != "$changed" ]]
echo 'T6: alteração de linha e primeiro uso de sequência detectados.'
for migration in "$runtime"/db/[0-9][0-9][0-9].sql; do
  [[ ${migration##*/} == 028.sql ]] && break
  sql < "$migration"
done
password=$(openssl rand -hex 20)
sql <<SQL
CREATE ROLE lab_app LOGIN PASSWORD '$password';
GRANT USAGE ON SCHEMA public TO lab_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO lab_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO lab_app;
SQL
export DATABASE_URL="postgresql://lab_app:$password@127.0.0.1:5432/postgres"
unset password
expect_refusal() {
  rm -f "$tmp/probe"
  docker run --cidfile "$tmp/probe" --rm -i --network "$1" "${limits[@]}" -e DATABASE_URL "$image" --input-type=module - "${2:-configured}" <scripts/verify-startup-failure.mjs
  [[ $(docker exec "$pg" psql -XAtq -U postgres -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM public.projects') == 0 ]]
}
expect_refusal none unconfigured
expect_refusal none
expect_refusal "container:$pg"
for migration in "$runtime"/db/[0-9][0-9][0-9].sql; do
  [[ ${migration##*/} < 028.sql ]] && continue
  sql < "$migration"
done
sql <<'SQL'
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO lab_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO lab_app;
ALTER TABLE public.pages RENAME COLUMN cta_checked_at TO missing_column;
SQL
expect_refusal "container:$pg"
echo 'ALTER TABLE public.pages RENAME COLUMN missing_column TO cta_checked_at' | sql
# Rename only in the disposable fixture. The trigger continues to fire.
echo 'ALTER TRIGGER observation_insert ON public.observations RENAME TO unexpected_trigger' | sql
expect_refusal "container:$pg"
echo 'ALTER TRIGGER unexpected_trigger ON public.observations RENAME TO observation_insert' | sql
# Only this disposable PG17 instance is used. Confirm the same role can
# read the complete schema on both sides of the missing-row test.
check_schema() {
  rm -f "$tmp/probe"
  docker run --cidfile "$tmp/probe" --rm -i --network "container:$pg" "${limits[@]}" -e DATABASE_URL "$image" --input-type=module <<'JS'
import { Pool } from "pg";
import { assertLabSchema } from "./dist/apps/lab/startup.js";
const db = new Pool({connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 2000, statement_timeout: 5000});
try {
  await assertLabSchema(db);
} catch {
  console.error("T6: esquema completo indisponível para o laboratório.");
  process.exitCode = 1;
} finally {
  await db.end();
}
JS
}
check_schema
echo 'DELETE FROM public.recovery_generation WHERE singleton' | sql
expect_refusal "container:$pg"
[[ $(docker exec "$pg" psql -XAtq -U postgres -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM public.recovery_generation') == 0 ]]
sql < "$runtime/db/028.sql"
check_schema
echo 'T6: geração ausente recusada sem recriação automática e recuperada pela migração 028.'
queue_read() {
  local access
  access=$(docker exec "$pg" psql -XAtq -U postgres -v ON_ERROR_STOP=1 -c "SELECT has_table_privilege('lab_app','public.jobs','SELECT')")
  [[ $access == "$1" ]]
}
queue_read t
echo 'REVOKE SELECT ON public.jobs FROM lab_app' | sql
queue_read f
expect_refusal "container:$pg"
echo 'GRANT SELECT ON public.jobs TO lab_app' | sql
queue_read t
echo 'T6: recusas sem configuração, banco, 028, coluna, gatilho esperado e leitura da fila validadas.'
# Separate diagnostic process, with no worker, sample sites or demo data.
probe_password=$(openssl rand -hex 20)
sql <<SQL
CREATE ROLE diagnostic_reader LOGIN PASSWORD '$probe_password';
GRANT USAGE ON SCHEMA public TO diagnostic_reader;
GRANT SELECT(singleton,generation) ON public.recovery_generation TO diagnostic_reader;
GRANT SELECT(installation_id,source,event_id,received_at) ON public.observations TO diagnostic_reader;
SQL
diagnostic_url="postgresql://diagnostic_reader:$probe_password@127.0.0.1:5432/postgres"
# The restored-database role must obey the same least-privilege projection.
for query in 'SELECT payload FROM public.observations LIMIT 0' \
  'SELECT lease_token FROM public.jobs LIMIT 0'; do
  result=$(printf 'SET ROLE rollback_reader; %s;\n' "$query" | restored_sql 2>&1 || true)
  [[ $result == *'42501'* ]] || { echo 'Leitor da restauração não recusou coluna sensível.' >&2; exit 1; }
done
printf 'SET ROLE rollback_reader; SELECT installation_id,source,event_id,received_at FROM public.observations LIMIT 0; SELECT installation_id,source,event_id,status FROM public.jobs LIMIT 0;\n' | restored_sql
diagnostic_refusal() {
  rm -f "$tmp/probe"
  DATABASE_URL="$1" docker run --cidfile "$tmp/probe" --rm -i --network "container:$pg" "${diagnostic_limits[@]}" -e DATABASE_URL "$diagnostic_image" --input-type=module <<'JS'
import { spawnSync } from "node:child_process";
const result=spawnSync(process.execPath,["dist/apps/public/diagnostic.js"],{timeout:10000,killSignal:"SIGKILL"});
if(result.error || result.status!==1 || result.signal || result.stdout.length ||
  result.stderr.toString()!=="Falha no diagnóstico local.\n") process.exit(1);
JS
}
diagnostic_refusal "$diagnostic_url"
grant_jobs='GRANT SELECT(installation_id,source,event_id,status) ON public.jobs TO diagnostic_reader'
echo "$grant_jobs" | sql
# Execute as the diagnostic role and accept only PostgreSQL insufficient_privilege (42501).
for query in 'SELECT payload FROM public.observations LIMIT 0' \
  'SELECT lease_token FROM public.jobs LIMIT 0'; do
  result=$(printf 'SET ROLE diagnostic_reader; %s;\n' "$query" | docker exec -i "$pg" psql -Xv VERBOSITY=verbose -U postgres -d postgres 2>&1 || true)
  [[ $result == *'42501'* ]] || { echo 'A negação de coluna sensível não retornou SQLSTATE 42501.' >&2; exit 1; }
done
# Positive control: all explicitly approved columns remain readable.
printf 'SET ROLE diagnostic_reader; SELECT installation_id,source,event_id,received_at FROM public.observations LIMIT 0; SELECT installation_id,source,event_id,status FROM public.jobs LIMIT 0;\n' | docker exec -i "$pg" psql -Xq -U postgres -d postgres
unset probe_password
echo "UPDATE public.recovery_generation SET generation='00000000-0000-0000-0000-000000000000' WHERE singleton" | sql
diagnostic_refusal "$diagnostic_url"
echo "UPDATE public.recovery_generation SET generation=gen_random_uuid() WHERE singleton" | sql
diagnostic_refusal "$diagnostic_url?options=invalid"
sql <<'SQL'
CREATE SEQUENCE public.diagnostic_probe;
CREATE ROLE probe_group NOLOGIN;
GRANT probe_group TO diagnostic_reader;
SQL
for permission in 'INSERT ON public.jobs' 'UPDATE ON public.jobs' 'DELETE ON public.jobs' \
  'TRUNCATE ON public.jobs' 'INSERT(status) ON public.jobs' 'UPDATE(status) ON public.jobs' 'CREATE ON SCHEMA public' \
  'USAGE ON SEQUENCE public.diagnostic_probe' 'UPDATE ON SEQUENCE public.diagnostic_probe'; do
  echo "GRANT $permission TO diagnostic_reader" | sql
  diagnostic_refusal "$diagnostic_url"
  echo "REVOKE $permission FROM diagnostic_reader" | sql
done
app=$(DATABASE_URL="$diagnostic_url" docker run -d --network "container:$pg" "${diagnostic_limits[@]}" -e DATABASE_URL "$diagnostic_image")
unset diagnostic_url
probe_http() {
  docker exec -i "$app" /bin/node --input-type=module - "$1" <scripts/verify-diagnostic.mjs
}
probe_http ready
echo 'GRANT UPDATE(status) ON public.jobs TO probe_group' | sql
probe_http unavailable
echo 'REVOKE UPDATE(status) ON public.jobs FROM probe_group' | sql
probe_http ready
echo 'T6: recusa de escrita efetiva e recuperação após revogação verificadas.'
echo 'REVOKE SELECT(installation_id,source,event_id,status) ON public.jobs FROM diagnostic_reader' | sql
probe_http unavailable
echo "$grant_jobs" | sql
probe_http ready
docker stop -t 10 "$app" >/dev/null
[[ $(docker inspect -f '{{.State.ExitCode}}' "$app") == 0 ]]
docker rm -v "$app" >/dev/null
app=
sql <<'SQL'
DO $check$
DECLARE
  rel regclass;
  populated boolean;
BEGIN
  FOR rel IN SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace
    AND relkind='r' AND relname <> 'recovery_generation'
  LOOP
    EXECUTE format('SELECT EXISTS (SELECT FROM %s)',rel) INTO populated;
    IF populated THEN RAISE EXCEPTION 'Dados inesperados no diagnóstico'; END IF;
  END LOOP;
END
$check$;
SQL
echo 'T6: diagnóstico independente, somente leitura, prontidão recuperada e nenhuma carga de exemplo.'
app=$(docker run -d --network "container:$pg" "${limits[@]}" -e DATABASE_URL "$image")
unset DATABASE_URL POSTGRES_PASSWORD
ready=0
for i in {1..30}; do
  if docker exec "$app" /bin/node -e 'process.exit(require("node:fs").existsSync(".local/admin.key") ? 0 : 1)' ; then ready=1; break; fi
  [[ $(docker inspect -f '{{.State.Running}}' "$app") == true ]] || exit 1
  sleep 1
done
if (( ! ready )); then echo 'Painel indisponível após 30 tentativas.' >&2; exit 1; fi
docker exec -i "$app" /bin/node --input-type=module <scripts/verify-image-http.mjs
job_state() {
  docker exec "$pg" psql -XAtq -U postgres -v ON_ERROR_STOP=1 -c "
    SELECT status FROM public.jobs
    WHERE event_id='18300000-0000-4000-8000-000000000153' AND source='runtime'
      AND NOT EXISTS (SELECT FROM public.incidents)
      AND NOT EXISTS (SELECT FROM public.outbox)"
}
echo 'REVOKE SELECT ON public.jobs FROM lab_app' | sql
queue_read f
sql < scripts/image-job.sql
docker exec -i "$app" /bin/node --input-type=module <<'JS'
import assert from "node:assert/strict";
for (const [path, status, expected] of [["live",200,{live:true}],["ready",503,{ready:false}]]) {
  const response = await fetch("http://127.0.0.1:4310/"+path, {redirect:"error",signal:AbortSignal.timeout(5000)});
  assert.equal(response.status,status);
  assert.deepEqual(await response.json(), expected);
}
JS
[[ $(job_state) == pending ]]
echo 'GRANT SELECT ON public.jobs TO lab_app' | sql
queue_read t
for i in {1..20}; do
  state=$(job_state)
  [[ $state == done ]] && break
  [[ $state == pending ]] || exit 1
  sleep 0.5
done
if [[ $state != done ]]; then echo 'Fila não retomou o processamento.' >&2; exit 1; fi
docker exec -i "$app" /bin/node --input-type=module <scripts/verify-image-http.mjs
echo "T6: perda de acesso à fila e recuperação sem reinício validadas."
docker stop -t 10 "$app" >/dev/null
[[ $(docker inspect -f '{{.State.ExitCode}}' "$app") == 0 ]]
echo "T6: imagem local isolada aprovada e encerrada sem publicar portas."
