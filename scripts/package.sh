#!/usr/bin/env bash
# Local lab build from the committed tree only. Write the archive to stdout.
set -euo pipefail
umask 077
export LC_ALL=C
cd "$(dirname "$0")/.."
revision=$(git rev-parse --verify HEAD)
if (( $# )); then
  if [[ $# != 1 || ! $1 =~ ^[0-9a-f]{40}$ ]] || ! git merge-base --is-ancestor "$1" "$revision"; then
    echo 'Revisão inválida ou fora do histórico local.' >&2
    exit 1
  fi
  revision=$1
fi
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
mkdir "$tmp/src" "$tmp/bundle"
git archive "$revision" -- apps packages db releases/browser scripts/compat.mjs \
  tsconfig.json tsconfig.build.json package.json package-lock.json |
  tar -xf - -C "$tmp/src"
(
  cd "$tmp/src"
  env -i PATH="$PATH" HOME="$HOME" LC_ALL=C npm ci --ignore-scripts --no-audit --no-fund --prefer-offline
  env -i PATH="$PATH" HOME="$HOME" LC_ALL=C npm run build
  mkdir ../bundle/db
  cp db/[0-9][0-9][0-9].sql ../bundle/db/
  cp package.json package-lock.json ../bundle/
  mv dist ../bundle/
  # Only the expected build outputs can enter a lab archive.
  if find ../bundle/dist -type f ! -name '*.js' ! -path '../bundle/dist/web/index.html' \
    ! -path '../bundle/dist/web/admin.css' ! -path '../bundle/dist/browser/integrity.json' -print | grep .; then
    echo 'Formato inesperado no build.' >&2
    exit 1
  fi
) >&2
cd "$tmp/bundle"
test -s dist/apps/public/app.js
test -s dist/apps/lab/start.js
test -s dist/web/admin.js
test -s dist/browser/integrity.json
test -s db/001.sql
if [[ -n $(find . ! -type d ! -type f -print -quit) ]]; then
  echo 'Entrada inesperada no pacote.' >&2
  exit 1
fi
printf 'profile=lab\nrevision=%s\nnode=%s\nnpm=%s\n' "$revision" "$(node -v)" "$(npm -v)" > BUILD
find BUILD db dist package.json package-lock.json -type f -print0 |
  sort -z | xargs -0 sha256sum > SHA256SUMS
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --mode='u=rwX,go=' \
  -cf - BUILD SHA256SUMS db dist package.json package-lock.json | gzip -n
