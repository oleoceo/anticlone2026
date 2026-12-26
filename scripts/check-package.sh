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
diagnostic_change=$(git rev-list --first-parent -1 HEAD -- apps/public/diagnostic.ts)
diagnostic_previous=$(git rev-parse --verify "$diagnostic_change^1")
# Skip documentation-only revisions and compare with the preceding application tree.
change=$(git rev-list --first-parent -1 HEAD -- apps packages db releases/browser \
  scripts/compat.mjs package.json package-lock.json tsconfig.json tsconfig.build.json)
previous=$(git rev-parse --verify "$change^1") || {
  echo 'O ensaio precisa do histórico anterior à última mudança da aplicação.' >&2
  exit 1
}
node --test scripts/prepare-package-cache.test.mjs
export PACKAGE_CACHE="$tmp/npm-cache"
node scripts/prepare-package-cache.mjs "$PACKAGE_CACHE" "$expected" "$diagnostic_previous" "$previous"
bash scripts/package-diagnostic.sh "$diagnostic_previous" > "$tmp/older.tar.gz"
bash scripts/package-diagnostic.sh > "$tmp/diagnostic.tar.gz"
bash scripts/package-diagnostic.sh > "$tmp/diagnostic-repeat.tar.gz"
cmp "$tmp/diagnostic.tar.gz" "$tmp/diagnostic-repeat.tar.gz"
bash scripts/package.sh > "$tmp/lab.tar.gz"
bash scripts/package.sh > "$tmp/repeat.tar.gz"
cmp "$tmp/lab.tar.gz" "$tmp/repeat.tar.gz"
bash scripts/package.sh "$previous" > "$tmp/previous.tar.gz"
root=$PWD
node --test scripts/{lab,diagnostic}-signature.test.mjs
digest=$(sha256sum "$tmp/lab.tar.gz")
verify_digest() {
  [[ $(sha256sum "$tmp/lab.tar.gz") == "$digest" ]] || {
    echo "O pacote da revisão atual mudou durante o ensaio." >&2
    exit 1
  }
}
signature="$root/scripts/lab-signature.mjs"
node "$signature" keygen "$tmp/private.pem" "$tmp/public.pem"
node "$signature" sign "$tmp/private.pem" "$expected" "$tmp/lab.tar.gz" "$tmp/lab.sig"
node "$signature" sign "$tmp/private.pem" "$previous" "$tmp/previous.tar.gz" "$tmp/previous.sig"
node "$signature" keygen "$tmp/diagnostic-private.pem" "$tmp/diagnostic-public.pem"
node "$signature" sign-diagnostic "$tmp/diagnostic-private.pem" "$expected" "$tmp/diagnostic.tar.gz" "$tmp/diagnostic.sig"
node "$signature" sign-diagnostic "$tmp/diagnostic-private.pem" "$diagnostic_previous" "$tmp/older.tar.gz" "$tmp/older.sig"
rm "$tmp/private.pem" "$tmp/diagnostic-private.pem"
reject_wrong_key() {
  local status=0
  node "$signature" "$1" "$tmp/$2" "$expected" "$tmp/$3.tar.gz" "$tmp/$3.sig" >"$tmp/refused" 2>/dev/null || status=$?
  [[ $status == 1 && ! -s $tmp/refused ]]
}
reject_wrong_key verify-diagnostic public.pem diagnostic
reject_wrong_key verify diagnostic-public.pem lab
prepare_diagnostic() (
  local profile=$1 revision=$2
  mkdir "$tmp/$profile"
  node "$signature" verify-diagnostic "$tmp/diagnostic-public.pem" "$revision" "$tmp/$profile.tar.gz" "$tmp/$profile.sig" |
    tar --no-same-owner --no-same-permissions -xzf - -C "$tmp/$profile"
  cd "$tmp/$profile"
  grep -Fxq "revision=$revision" BUILD
  grep -Fxq 'profile=diagnostic' BUILD
  sha256sum --strict --quiet -c SHA256SUMS
  [[ $(find . -mindepth 1 -maxdepth 1 -printf '%f\n' | LC_ALL=C sort) == $'BUILD\nSHA256SUMS\ndist\nnode_modules\npackage-lock.json\npackage.json' ]]
  [[ -z $(find . ! -type d ! -type f -print -quit) ]]
  inventory() {
    find BUILD dist node_modules package.json package-lock.json -type f -print0 |
      LC_ALL=C sort -z | xargs -0 sha256sum
  }
  inventory > "$tmp/manifest"
  cmp SHA256SUMS "$tmp/manifest"
  extra=dist/unlisted.js
  test ! -e "$extra"
  printf 'synthetic\n' > "$extra"
  inventory > "$tmp/with-extra"
  rm "$extra"
  if cmp -s SHA256SUMS "$tmp/with-extra"; then exit 1; else [[ $? == 1 ]]; fi
  inventory > "$tmp/manifest"
  cmp SHA256SUMS "$tmp/manifest"
  node --check dist/apps/public/diagnostic.js
)
prepare_diagnostic diagnostic "$expected"
prepare_diagnostic older "$diagnostic_previous"
if cmp -s "$tmp/diagnostic/dist/apps/public/diagnostic.js" "$tmp/older/dist/apps/public/diagnostic.js"; then
  echo 'Diagnósticos sem diferença de executável.' >&2
  exit 1
else
  [[ $? == 1 ]]
fi
echo 'T6: pacote de diagnóstico reproduzível e assinatura de perfil verificados.'

prepare_runtime() (
  local profile=$1 revision=$2 archive=$3
  mkdir "$tmp/$profile"
  node "$signature" verify "$tmp/public.pem" "$revision" "$tmp/$archive.tar.gz" "$tmp/$archive.sig" |
    tar --no-same-owner --no-same-permissions -xzf - -C "$tmp/$profile"
  cd "$tmp/$profile"
  grep -Fxq "revision=$revision" BUILD
  grep -Fxq 'profile=lab' BUILD
  sha256sum --strict --quiet -c SHA256SUMS
  test ! -e db/test.sql
  test ! -e .local
  test ! -e .env
  npm ci --omit=dev --ignore-scripts --no-fund --no-audit --offline --cache "$PACKAGE_CACHE"
)
verify_runtime() (
  cd "$tmp/$1"
  export DATABASE_URL=$restore_url
  RESTORE_PHASE=$2 node --input-type=module < "$root/scripts/verify-runtime.mjs"
  node --input-type=module < "$root/scripts/verify-restored-alerts.mjs"
  echo "Pacote $1 aprovado em restore_check."
)
DATABASE_URL="$restore_url" bash scripts/check-services.sh "${1:?}"
prepare_runtime lab "$expected" lab
DATABASE_URL="${restore_url%/*}/admin_clean" node scripts/verify-admin.mjs "$tmp/lab" "${1:?}"
docker exec "$1" createdb -U postgres worker_check
cat "$tmp/lab"/db/0*.sql | docker exec -i "$1" psql -Xq -U postgres -v ON_ERROR_STOP=1 -d worker_check
(cd "$tmp/lab" && DATABASE_URL="${restore_url%/*}/worker_check" node --input-type=module < "$root/scripts/verify-worker.mjs")
(cd "$tmp/lab" && DATABASE_URL="${restore_url%/*}/worker_check" node --input-type=module < "$root/scripts/verify-receipts.mjs")
prepare_runtime previous "$previous" previous
verify_runtime lab current
verify_runtime previous previous
verify_digest
prepare_runtime resumed "$expected" lab
verify_runtime resumed resumed
bash scripts/check-image.sh "$tmp/resumed" "$tmp/diagnostic" "$tmp/older" "${1:?}"
verify_digest
echo "Ensaio de retorno $expected -> $previous -> $expected"
(cd "$tmp" && sha256sum lab.tar.gz previous.tar.gz diagnostic.tar.gz)
