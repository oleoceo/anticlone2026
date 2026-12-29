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
target=
cleanup() {
  local result=$?
  if [[ $target =~ ^[a-f0-9]{64}$ && $target != "$1" ]]; then
    docker stop -t 5 "$target" >/dev/null || result=1
  fi
  if [[ -s $tmp/image-tag ]]; then
    docker image rm "$(cat "$tmp/image-tag")" >/dev/null || result=1
  fi
  rm -rf -- "$tmp"
  exit "$result"
}
trap 'cleanup "${1:-}"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
expected=$(git rev-parse HEAD)
signature=scripts/lab-signature.mjs
archive="$tmp/services.tar.gz"
bash scripts/package.sh --services-local > "$archive"
if bash scripts/build-services-offline.sh "$(git rev-parse HEAD^)" > "$tmp/wrong" 2> "$tmp/error"; then
  exit 1
else
  test "$?" -eq 1
fi
test ! -s "$tmp/wrong"
grep -Fxq 'A revisão ou o empacotador não corresponde à referência.' "$tmp/error"
PACKAGE_CACHE="${PACKAGE_CACHE:-$HOME/.npm}" bash scripts/build-services-offline.sh "$expected" > "$tmp/repeat.tar.gz"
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
python3 -I scripts/test-remittance.py
node --test scripts/check-release.test.mjs scripts/service-line.test.mjs
bash scripts/test-stage.sh "$tmp" "$expected"
bash scripts/check-services-image.sh "$tmp/services" "$tmp"
# Approved historical baseline after the parser update, with schema 032.
previous=218bf94dd7211f2d5b1e9770484cb6dcf89e0dd1
test "$previous" != "$expected"
bash scripts/package.sh --services-local "$previous" > "$tmp/previous.tar.gz"
node "$signature" sign-services "$tmp/private.pem" "$previous" "$tmp/previous.tar.gz" "$tmp/previous.sig"
bash scripts/stage-services.sh "$tmp/public.pem" "$previous" "$tmp/previous.tar.gz" "$tmp/previous.sig" "$tmp/baseline"
docker exec "${1:?}" createdb -U postgres services_check
(
  export PGHOST=127.0.0.1 PGUSER=postgres PGDATABASE=services_check PGCONNECT_TIMEOUT=5
  export PGPORT PGPASSFILE="$tmp/pgpass"
  PGPORT=$(docker port "$1" 5432/tcp | cut -d: -f2)
  [[ $PGPORT =~ ^[0-9]+$ && $restore_url == *":$PGPORT/restore_check" ]]
  pass=${restore_url#postgresql://postgres:}
  printf '127.0.0.1:%s:services_check:postgres:%s\n' "$PGPORT" "${pass%%@*}" > "$PGPASSFILE"
  unset PGPASSWORD PGSERVICE PGSERVICEFILE PGHOSTADDR
  bash scripts/migrate-services.sh "$tmp/services/db"
)
password=$(openssl rand -hex 20)
target=$(POSTGRES_PASSWORD="$password" docker run -d --rm --label anticlone.t6=synthetic -e POSTGRES_PASSWORD -p 127.0.0.1::5432 postgres:17-alpine)
[[ $target =~ ^[a-f0-9]{64}$ && $target != "$1" ]]
port=$(docker port "$target" 5432/tcp | cut -d: -f2)
[[ $port =~ ^[0-9]+$ ]]
for attempt in {1..30}; do
  if docker exec "$target" pg_isready -q -h 127.0.0.1 -U postgres; then break; fi
  sleep 1
done
docker exec "$target" pg_isready -q -h 127.0.0.1 -U postgres
RESTORE_SERVICES_URL="postgresql://postgres:$password@127.0.0.1:$port/services_restored" \
DATABASE_URL="${restore_url%/*}/services_check" node scripts/verify-services.mjs "$tmp/services" "$1" "$tmp" "$tmp/baseline" "$target" "$(cat "$tmp/image-id")"
