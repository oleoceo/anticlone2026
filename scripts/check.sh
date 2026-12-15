#!/usr/bin/env bash
set -euo pipefail
npm run lint
npm run typecheck
npm test
npm run build
npm audit --audit-level=high
export POSTGRES_PASSWORD="$(openssl rand -hex 20)"
id=$(docker run --rm -d --label anticlone.t6=synthetic -e POSTGRES_PASSWORD -p 127.0.0.1::5432 postgres:17-alpine)
witness_id=
cleanup_clusters() {
  local result=$? cluster
  trap - EXIT
  for cluster in "$witness_id" "$id"; do
    [[ -n $cluster ]] || continue
    if ! docker stop -t 5 "$cluster" >/dev/null; then
      echo 'Falha ao encerrar PG17 descartável.' >&2
      if (( result == 0 )); then result=1; fi
    fi
  done
  exit "$result"
}
trap cleanup_clusters EXIT
await_cluster() {
  local cluster=$1 i
  for i in {1..60}; do
    if docker exec "$cluster" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then return 0; fi
    sleep 1
  done
  echo 'PG17 descartável indisponível após 60 tentativas.' >&2
  return 1
}
await_cluster "$id"
port=$(docker port "$id" 5432/tcp | cut -d: -f2)
export DATABASE_URL="postgresql://postgres:$POSTGRES_PASSWORD@127.0.0.1:$port/postgres"
for file in db/001.sql db/001.sql db/002.sql db/002.sql db/003.sql db/003.sql db/test.sql; do
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < "$file"
done
# Exercise upgrade on populated M3 data, including repeat application.
docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO projects VALUES ('10000000-0000-4000-8000-000000000000','http://127.0.0.1:5010');
SQL
for pass in 1 2; do
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/004.sql
done
docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
 IF NOT EXISTS (SELECT FROM projects WHERE id='10000000-0000-4000-8000-000000000000' AND name='Projeto sem nome' AND original_origin='http://127.0.0.1:5010') THEN
   RAISE EXCEPTION 'Projeto M3 perdido';
 END IF;
END $$;
SQL
docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO installations VALUES ('20000000-0000-4000-8000-000000000000','10000000-0000-4000-8000-000000000000');
SQL
for pass in 1 2; do
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/005.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/006.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/007.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/008.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/009.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/010.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/011.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/012.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/013.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/014.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/015.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/016.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/017.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/018.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/019.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/020.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/021.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/022.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/023.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/024.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/025.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/026.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/027.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/028.sql
  if [[ $pass == 1 ]]; then
    node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { Pool } from "pg";
import { assertLabSchema } from "./dist/apps/lab/startup.js";
const db = new Pool({ connectionString: process.env.DATABASE_URL });
try {
  await assert.rejects(assertLabSchema(db), {code: "42P01"});
} finally {
  await db.end();
}
JS
  fi
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/029.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/030.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/031.sql
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < db/032.sql
  current=$(docker exec "$id" psql -U postgres -XAtq -v ON_ERROR_STOP=1 -c 'SELECT generation FROM public.recovery_generation')
  if [[ $pass == 1 ]]; then
    initial_generation=$current
  else
    [[ -n "$current" && "$current" == "$initial_generation" ]]
  fi
done
docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
 IF NOT EXISTS (SELECT FROM installations WHERE id='20000000-0000-4000-8000-000000000000' AND project_id='10000000-0000-4000-8000-000000000000' AND request_id IS NULL AND name IS NULL) THEN
   RAISE EXCEPTION 'Instalação M4A perdida';
 END IF;
 IF NOT EXISTS (SELECT FROM projects WHERE id='10000000-0000-4000-8000-000000000000' AND description IS NULL AND revision IS NOT NULL AND ticket_cents IS NULL AND conversion_bps IS NULL AND NOT alerts_paused AND NOT archived) THEN
   RAISE EXCEPTION 'Projeto anterior alterado';
 END IF;
 BEGIN
   UPDATE projects SET description=repeat('x',501) WHERE id='10000000-0000-4000-8000-000000000000';
   RAISE EXCEPTION 'Descrição inválida aceita';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
END $$;
SQL
# T6 startup matrix, isolated from the preview and the integration suite.
node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { Client } from "pg";
import { assertLabSchema } from "./dist/apps/lab/startup.js";

const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
async function scenario(sql, expectedError) {
  await db.query("BEGIN");
  try {
    await db.query(sql);
    if (expectedError) await assert.rejects(assertLabSchema(db), expectedError, sql);
    else await assertLabSchema(db);
  } finally {
    await db.query("ROLLBACK");
  }
  await assertLabSchema(db);
}
try {
  await assertLabSchema(db);
  for (const [table, trigger] of [
    ["observations", "observation_insert"],
    ["projects", "project_recovery_generation"],
    ["pages", "page_recovery_generation"],
  ]) {
    for (const mode of ["DISABLE", "ENABLE REPLICA", "ENABLE ALWAYS", "ENABLE"]) {
      const blocked = mode === "DISABLE" || mode === "ENABLE REPLICA";
      await scenario(
        `ALTER TABLE public.${table} ${mode} TRIGGER ${trigger}`,
        blocked ? { message: "Esquema indisponível" } : null,
      );
    }
  }
  for (const table of ["execution_attempts", "execution_events"]) {
    await scenario(`ALTER TABLE public.${table} RENAME TO missing_proof`, { code: "42P01" });
  }
  for (const [table, column] of [
    ["execution_attempts", "expires_at"],
    ["execution_events", "status"],
  ]) {
    await scenario(
      `ALTER TABLE public.${table} RENAME COLUMN ${column} TO missing_column`,
      { code: "42703" },
    );
  }
  await scenario("DELETE FROM public.recovery_generation WHERE singleton", {
    message: "Esquema indisponível",
  });
  for (const timing of [
    "DEFERRABLE INITIALLY DEFERRED",
    "DEFERRABLE INITIALLY IMMEDIATE",
    "NOT DEFERRABLE",
  ]) {
    await scenario(
      `DROP TRIGGER observation_insert ON public.observations;
       CREATE CONSTRAINT TRIGGER observation_insert AFTER INSERT ON public.observations
       ${timing} FOR EACH ROW EXECUTE FUNCTION public.enqueue_observation()`,
      { message: "Esquema indisponível" },
    );
  }
  for (const definition of [
    "BEFORE INSERT ON public.observations FOR EACH ROW EXECUTE FUNCTION public.enqueue_observation()",
    "AFTER INSERT ON public.observations FOR EACH ROW EXECUTE FUNCTION public.enqueue_observation('synthetic')",
    "AFTER INSERT ON public.observations REFERENCING NEW TABLE AS new_rows FOR EACH ROW EXECUTE FUNCTION public.enqueue_observation()",
    "AFTER INSERT ON public.observations FOR EACH ROW EXECUTE FUNCTION public.rotate_recovery_generation()",
    "AFTER UPDATE ON public.observations FOR EACH ROW EXECUTE FUNCTION public.enqueue_observation()",
    "AFTER INSERT ON public.observations FOR EACH STATEMENT EXECUTE FUNCTION public.enqueue_observation()",
    "AFTER INSERT ON public.observations FOR EACH ROW WHEN (false) EXECUTE FUNCTION public.enqueue_observation()",
  ]) {
    await scenario(`CREATE OR REPLACE TRIGGER observation_insert ${definition}`, {
      message: "Esquema indisponível",
    });
  }
  for (const table of ["projects", "pages"]) {
    await scenario(
      `CREATE OR REPLACE TRIGGER ${table.slice(0, -1)}_recovery_generation
       AFTER DELETE ON public.${table} REFERENCING OLD TABLE AS wrong_rows
       FOR EACH STATEMENT EXECUTE FUNCTION public.rotate_recovery_generation()`,
      { message: "Esquema indisponível" },
    );
  }
  console.log("T6 startup OK (17 schema cases, 12 incompatible trigger definitions)");
} finally {
  await db.end();
}
JS
npm run integration

fingerprint() {
  docker exec -i "$id" psql -XAtq -v ON_ERROR_STOP=1 -U postgres -d "$1" <<'SQL'
SET TIME ZONE 'UTC';
SELECT format(
  'SELECT %L, count(*), md5(coalesce(string_agg(h, '''' ORDER BY h), ''''))
     FROM (SELECT md5(to_jsonb(t)::text) AS h FROM public.%I AS t) s',
  tablename, tablename)
FROM pg_tables WHERE schemaname='public' ORDER BY tablename
\gexec
SELECT format('SELECT %L, last_value, is_called FROM public.%I', sequencename, sequencename)
FROM pg_sequences WHERE schemaname='public' ORDER BY sequencename
\gexec
SQL
}

# Repetir 029 e 030 também com tentativas e eventos reais da suíte sintética.
populated=$(fingerprint postgres)
grep -Eq '^execution_attempts[|][1-9][0-9]*[|]' <<<"$populated"
grep -Eq '^execution_events[|][1-9][0-9]*[|]' <<<"$populated"
docker exec -i "$id" psql -Xq -U postgres -v ON_ERROR_STOP=1 < db/029.sql
docker exec -i "$id" psql -Xq -U postgres -v ON_ERROR_STOP=1 < db/030.sql
repeated=$(fingerprint postgres)
[[ $populated == "$repeated" ]]
echo 'T6: 029 e 030 repetidas com provas sintéticas preservaram dados e sequências.'

# Restore only synthetic data in the disposable PG17 container, after writers stop.
docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < scripts/restore-alerts.sql
# Synthetic stale snapshot, isolated from applications and all workers.
for scope in project page executions; do
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < "scripts/restore-$scope.sql"
done
docker exec -i "$id" psql -Xq -U postgres -v ON_ERROR_STOP=1 -d postgres < scripts/verify-executions.sql

generation() {
  docker exec "$id" psql -U postgres -XAtq -v ON_ERROR_STOP=1 -d "$1" \
    -c 'SELECT generation FROM public.recovery_generation WHERE singleton'
}
verify_generation() {
  local actual LC_ALL=C
  local uuid='^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  [[ $2 =~ $uuid ]] || return 2
  actual=$(generation "$1") || return 2
  [[ $actual =~ $uuid ]] || return 2
  [[ $actual == "$2" ]]
}
node --test scripts/backup-integrity.test.mjs scripts/recovery-reference.test.mjs
before_delete=$(generation postgres)
node scripts/check-backup.mjs "$id" restore_before_delete "$before_delete"
verify_generation restore_before_delete "$before_delete"
docker exec -i "$id" psql -Xq -U postgres -v ON_ERROR_STOP=1 -d restore_before_delete < scripts/verify-executions.sql
node scripts/remove-fixtures.mjs
docker exec -i "$id" psql -Xq -U postgres -v ON_ERROR_STOP=1 -d postgres < scripts/verify-removal.sql
current_generation=$(generation postgres)
if verify_generation restore_before_delete "$current_generation"; then
  echo 'Backup antigo aceito após exclusão.' >&2
  exit 1
else
  if [[ $? != 1 ]]; then
    echo 'Não foi possível conferir a geração do backup.' >&2
    exit 1
  fi
fi
echo 'T6: backup anterior à exclusão recusado antes da inicialização.'
witness_id=$(POSTGRES_PASSWORD="$(openssl rand -hex 20)" docker run --rm -d --network none --label anticlone.t6=witness -e POSTGRES_PASSWORD postgres:17-alpine)
await_cluster "$witness_id"
node scripts/check-backup.mjs "$id" restore_check "$current_generation" "$before_delete" "$witness_id"
docker stop -t 5 "$witness_id" >/dev/null
witness_id=
# Corrupt only the already rejected synthetic copy. Never repair a backup
# by manufacturing a generation that cannot be compared to the source.
expect_unverifiable() {
  local status=0
  verify_generation "$1" "$2" || status=$?
  [[ $status == 2 ]] || { echo 'Geração não verificável classificada incorretamente.' >&2; exit 1; }
}
expect_unverifiable restore_before_delete 'invalid'
docker exec "$id" psql -Xq -U postgres -v ON_ERROR_STOP=1 -d restore_before_delete \
  -c 'DELETE FROM public.recovery_generation WHERE singleton'
empty_generation=$(generation restore_before_delete)
[[ -z $empty_generation ]]
expect_unverifiable restore_before_delete "$current_generation"
verify_generation postgres "$current_generation"
echo 'T6: referência inválida e geração ausente no backup recusadas.'
docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < scripts/verify-removal.sql


structure() {
  docker exec -i "$id" psql -XAtq -U postgres -v ON_ERROR_STOP=1 -d "$1" < scripts/restore-structure.sql
}
# A fresh, empty database keeps the drift fixtures out of both backups.
docker exec "$id" createdb -U postgres -T template0 structure_probe
probe_sql() {
  docker exec -i "$id" psql -XAtq -U postgres -v ON_ERROR_STOP=1 -d structure_probe
}
probe_sql <<'SQL'
CREATE TABLE public.column_probe (
  id bigint GENERATED ALWAYS AS IDENTITY,
  label varchar(40) NOT NULL DEFAULT 'lab',
  optional text,
  amount numeric(10,2)
);
CREATE FUNCTION public.t6_helper() RETURNS integer LANGUAGE sql AS 'SELECT 1';
CREATE FUNCTION public.t6_helper(integer) RETURNS integer LANGUAGE sql AS 'SELECT $1';
CREATE FUNCTION public.t6_trigger() RETURNS trigger LANGUAGE plpgsql AS
  'BEGIN PERFORM public.t6_helper(); RETURN NEW; END';
CREATE TRIGGER t6_insert AFTER INSERT ON public.column_probe
  FOR EACH ROW EXECUTE FUNCTION public.t6_trigger();
CREATE SEQUENCE public.link_probe MAXVALUE 10000;
CREATE SEQUENCE public.owner_probe OWNED BY public.column_probe.label;
SQL
baseline=$(structure structure_probe)
[[ $baseline =~ ^[0-9a-f]{64}$ ]]
check_drift() {
  local name=$1 ddl=$2 changed
  changed=$(
    {
      echo "BEGIN;"
      printf '%s\n' "$ddl"
      cat scripts/restore-structure.sql
      echo "ROLLBACK;"
    } | probe_sql
  )
  [[ $changed =~ ^[0-9a-f]{64}$ && $changed != "$baseline" ]] || {
    echo "T6: divergência estrutural não detectada em $name." >&2
    exit 1
  }
}
check_drift direct "CREATE OR REPLACE FUNCTION public.t6_trigger() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RETURN NEW; END';"
check_drift helper "CREATE OR REPLACE FUNCTION public.t6_helper() RETURNS integer LANGUAGE sql AS 'SELECT 2';"
check_drift overload "CREATE OR REPLACE FUNCTION public.t6_helper(integer) RETURNS integer LANGUAGE sql AS 'SELECT 3';"
probe_sql <<'SQL'
DROP FUNCTION public.t6_helper(integer);
CREATE FUNCTION public.t6_helper(integer) RETURNS integer LANGUAGE sql AS 'SELECT $1';
SQL
[[ $(structure structure_probe) == "$baseline" ]]
cases=()
while IFS='|' read -r name ddl; do
  cases+=("$name")
  check_drift "$name" "$ddl"
done < scripts/restore-column-cases.sql
[[ ${cases[*]} == 'rename add drop type width scale nullable default nodefault identity' ]]
check_drift order 'ALTER TABLE public.column_probe DROP COLUMN optional, ADD COLUMN optional text;'
# A recreated last column has a different physical attribute number only.
probe_sql <<'SQL'
ALTER TABLE public.column_probe DROP COLUMN amount, ADD COLUMN amount numeric(10,2);
SQL
[[ $(structure structure_probe) == "$baseline" ]]
check_drift increment 'ALTER SEQUENCE public.column_probe_id_seq INCREMENT BY 3;'
check_drift start 'ALTER SEQUENCE public.link_probe START WITH 10;'
check_drift minimum 'ALTER SEQUENCE public.link_probe MINVALUE 0;'
check_drift maximum 'ALTER SEQUENCE public.link_probe MAXVALUE 500;'
check_drift cycle 'ALTER SEQUENCE public.link_probe CYCLE;'
check_drift cache 'ALTER SEQUENCE public.link_probe CACHE 8;'
check_drift sequence_type 'ALTER SEQUENCE public.link_probe AS integer;'
check_drift ownership 'ALTER SEQUENCE public.link_probe OWNED BY public.column_probe.optional;'
check_drift owner_column 'ALTER SEQUENCE public.owner_probe OWNED BY public.column_probe.optional;'
[[ $(structure structure_probe) == "$baseline" ]]
echo 'T6: alterações de colunas e sequências detectadas e revertidas.'
expected_structure=$(structure postgres)
partial_structure=$(structure restore_control)
[[ $expected_structure =~ ^[0-9a-f]{64}$ && $partial_structure =~ ^[0-9a-f]{64}$ ]]
[[ $partial_structure != "$expected_structure" ]]
check_structure() {
  local restored
  restored=$(structure restore_check)
  [[ $restored == "$expected_structure" ]] || {
    echo 'Diferença nas colunas, sequências, índices, restrições, rotinas ou gatilhos restaurados.' >&2
    exit 1
  }
  echo 'T6: colunas, sequências, índices, restrições, rotinas e gatilhos públicos conferidos.'
}
check_structure

verify_generation restore_check "$current_generation"
verify_generation postgres "$current_generation"
cat scripts/verify-removal.sql scripts/removal-controls.sql |
  docker exec -i "$id" psql -Xq -U postgres -v ON_ERROR_STOP=1 -d restore_check
echo 'T6: UUIDs, hashes isolados e indisponibilidade da página irmã detectados.'
before=$(fingerprint postgres)
after=$(fingerprint restore_check)
if [[ -z "$before" || "$before" != "$after" ]]; then
  echo 'Divergência na restauração dos dados ou sequências.' >&2
  exit 1
fi
echo 'PG17: restauração sintética conferida em banco separado.'
DATABASE_URL="${DATABASE_URL%/*}/restore_check" node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { Pool } from "pg";
import { createApp } from "./dist/apps/public/app.js";
import { assertLabSchema } from "./dist/apps/lab/startup.js";
const db = new Pool({ connectionString: process.env.DATABASE_URL });
try {
  const database = await db.query("SELECT current_database() AS name");
  assert.equal(database.rows[0].name, "restore_check");
  await assertLabSchema(db);
  const app = await createApp(db);
  try {
    const response = await app.inject({ method: "GET", url: "/ready" });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {ready: true});
    console.log("PG17: API pronta no banco restaurado.");
  } finally {
    await app.close();
  }
} finally {
  await db.end();
}
JS

DATABASE_URL="${DATABASE_URL%/*}/restore_check" bash scripts/check-package.sh "$id"
verify_generation restore_check "$current_generation"
docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 -d restore_check < scripts/verify-removal.sql
check_structure
