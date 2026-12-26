#!/usr/bin/env bash
# Build from committed inputs only. Use the prepared cache for historical builds.
set -euo pipefail
umask 077
export LC_ALL=C
cd "$(dirname "$0")/.."
revision=$(git rev-parse --verify HEAD)
if (( $# )); then
  [[ $# == 1 && $1 =~ ^[0-9a-f]{40}$ ]]
  git merge-base --is-ancestor "$1" "$revision"
  revision=$1
fi
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
mkdir "$tmp/src" "$tmp/bundle"
git archive "$revision" -- apps/public/diagnostic.ts scripts/diagnostic-deps.mjs package.json package-lock.json |
  tar -xf - -C "$tmp/src"
(
  cd "$tmp/src"
  install_deps() {
    env -i PATH="$PATH" HOME="$HOME" LC_ALL=C npm ci --offline ${PACKAGE_CACHE:+--cache "$PACKAGE_CACHE"} --ignore-scripts --no-bin-links --no-audit --no-fund "$@"
  }
  install_deps
  node node_modules/typescript/bin/tsc --target ES2023 --module NodeNext --strict --skipLibCheck \
    --types node --rootDir . --outDir ../bundle/dist apps/public/diagnostic.ts
  node --input-type=module <<'JS'
import { readFileSync, writeFileSync } from "node:fs";
import { expectedPackages } from "./scripts/diagnostic-deps.mjs";
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
const {fastify, pg} = lock.packages[""].dependencies;
const root = {name:"anticlone-diagnostic",private:true,type:"module",dependencies:{fastify,pg}};
const packages = {"":root};
for (const path of Object.keys(expectedPackages(lock)).sort()) {
  const entry = lock.packages[path];
  if (!entry.integrity?.startsWith("sha512-")) throw Error("Integridade ausente");
  packages[path] = entry;
}
writeFileSync("../bundle/package.json",JSON.stringify(root)+"\n");
writeFileSync("../bundle/package-lock.json",JSON.stringify({name:root.name,lockfileVersion:3,requires:true,packages})+"\n");
JS
  cd ../bundle
  install_deps --omit=dev
  npm ls --all --offline ${PACKAGE_CACHE:+--cache "$PACKAGE_CACHE"} --omit=dev >/dev/null
  rm node_modules/.package-lock.json
  [[ $(find dist -type f) == dist/apps/public/diagnostic.js ]]
  [[ -z $(find . ! -type d ! -type f -print -quit) ]]
  printf 'profile=diagnostic\nrevision=%s\nnode=%s\nnpm=%s\n' "$revision" "$(node -v)" "$(npm -v)" > BUILD
  find BUILD dist node_modules package.json package-lock.json -type f -print0 |
    sort -z | xargs -0 sha256sum > SHA256SUMS
) >&2
cd "$tmp/bundle"
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --mode='u=rwX,go=' \
  -cf - BUILD SHA256SUMS dist node_modules package.json package-lock.json | gzip -n
