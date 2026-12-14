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
bash scripts/package.sh > "$tmp/lab.tar.gz"
bash scripts/package.sh > "$tmp/repeat.tar.gz"
cmp "$tmp/lab.tar.gz" "$tmp/repeat.tar.gz"
# Skip documentation-only revisions and compare with the preceding application tree.
change=$(git rev-list --first-parent -1 HEAD -- apps packages db releases/browser \
  scripts/compat.mjs package.json package-lock.json tsconfig.json tsconfig.build.json)
previous=$(git rev-parse --verify "$change^1") || {
  echo 'O ensaio precisa do histórico anterior à última mudança da aplicação.' >&2
  exit 1
}
bash scripts/package.sh "$previous" > "$tmp/previous.tar.gz"
root=$PWD
prepare_runtime() (
  local profile=$1 revision=$2
  mkdir "$tmp/$profile"
  tar -xzf "$tmp/$profile.tar.gz" -C "$tmp/$profile"
  cd "$tmp/$profile"
  grep -Fxq "revision=$revision" BUILD
  grep -Fxq 'profile=lab' BUILD
  sha256sum --strict --quiet -c SHA256SUMS
  test ! -e db/test.sql
  test ! -e .local
  test ! -e .env
  npm ci --omit=dev --ignore-scripts --no-fund --no-audit --prefer-offline
)
verify_runtime() (
  cd "$tmp/$1"
  export DATABASE_URL=$restore_url
  RESTORE_PHASE=$2 node --input-type=module < "$root/scripts/verify-runtime.mjs"
  node --input-type=module < "$root/scripts/verify-restored-alerts.mjs"
  echo "Pacote $1 aprovado em restore_check."
)
prepare_runtime lab "$expected"
prepare_runtime previous "$previous"
verify_runtime lab current
verify_runtime previous previous
verify_runtime lab resumed
echo "Ensaio de retorno $expected -> $previous -> $expected"
(cd "$tmp" && sha256sum lab.tar.gz previous.tar.gz)
