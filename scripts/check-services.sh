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
DATABASE_URL="${restore_url%/*}/services_check" node scripts/verify-services.mjs "$tmp/services" "$1" "$tmp"
