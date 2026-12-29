#!/usr/bin/env bash
# Only for the private services-local tree just staged by check-services.sh.
set -euo pipefail
umask 077
export LC_ALL=C
runtime=${1:?}
owner=${2:?}
[[ $runtime == "$owner/services" && -d $owner ]]
[[ $runtime == /* && $(uname -sm) == 'Linux x86_64' ]]
grep -Fxq 'profile=services-local' "$runtime/BUILD"
grep -Fxq "node=$(node -v)" "$runtime/BUILD"
(cd "$runtime" && sha256sum --strict --quiet -c SHA256SUMS)
revision=$(sed -n 's/^revision=//p' "$runtime/BUILD")
[[ $revision =~ ^[0-9a-f]{40}$ && $revision == "$(git rev-parse HEAD)" ]]
tag=anticlone-services-check:$revision-$(openssl rand -hex 12)
tmp=$(mktemp -d)
cleanup() {
  local status=$?
  if [[ -s $tmp/image && ! -s $owner/image-tag ]]; then docker image rm "$tag" >/dev/null || status=1; fi
  rm -rf -- "$tmp"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
fs=$tmp/context/rootfs
mkdir -p "$fs"/{bin,lib64,lib/x86_64-linux-gnu,app}
cp scripts/services.Dockerfile "$tmp/context/Dockerfile"
cp -RP "$runtime"/{BUILD,package.json,dist,node_modules} "$fs/app/"
# No command shims are needed for direct Node entry points.
if [[ -d $fs/app/node_modules/.bin ]]; then rm -rf -- "$fs/app/node_modules/.bin"; fi
test -z "$(find "$fs/app" ! -type f ! -type d -print -quit)"
(
  cd "$fs/app"
  find BUILD package.json dist -type f -print0 | sort -z | xargs -0 sha256sum > "$tmp/content"
  grep -E '^[a-f0-9]{64}  (BUILD$|package\.json$|dist/)' "$runtime/SHA256SUMS" | sort -k2 > "$tmp/signed"
  cmp "$tmp/content" "$tmp/signed"
  find . -type f -print0 | sort -z | xargs -0 sha256sum > "$tmp/files"
)
binary=$(node -p 'process.execPath')
install -m 0555 "$binary" "$fs/bin/node"
install -m 0555 /lib64/ld-linux-x86-64.so.2 "$fs/lib64/"
ldd "$binary" > "$tmp/libs"
while read -r name arrow file _; do
  [[ $arrow == '=>' ]] || continue
  [[ $name =~ ^lib[a-zA-Z0-9.+_-]+$ && $file == /* ]]
  install -m 0555 "$file" "$fs/lib/x86_64-linux-gnu/$name"
done < "$tmp/libs"
chmod -R a+rX "$fs"
docker build --network=none --label "org.opencontainers.image.revision=$revision" --quiet --iidfile "$tmp/image" -t "$tag" "$tmp/context"
image=$(cat "$tmp/image")
[[ $(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image") == "$revision" ]]
limits=(--rm --cpus=1 --memory=512m --network none --read-only --cap-drop=ALL --security-opt=no-new-privileges --pids-limit=128)
docker run "${limits[@]}" -i "$image" --input-type=module < scripts/verify-services-image.mjs > "$tmp/actual"
cmp "$tmp/files" "$tmp/actual"
reject() {
  local status=0
  docker run "${limits[@]}" "$image" "dist/apps/$1.js" --check-config > "$tmp/out" 2> "$tmp/err" || status=$?
  test "$status" -eq 1
  test ! -s "$tmp/out"
  printf '%s\n' "$2" | cmp - "$tmp/err"
}
reject admin/start 'Falha ao iniciar ou encerrar o painel privado.'
reject public/ingestion 'Ingestão local indisponível.'
reject worker/start 'Fila local indisponível.'
reject worker/receipts 'Coletor local indisponível.'
echo 'T6 imagem local dos quatro serviços conferida sem rede.'
# The outer T6 owns the tag until the restored database checks finish.
printf '%s\n' "$image" > "$owner/image-id"
printf '%s\n' "$tag" > "$tmp/tag"
mv "$tmp/tag" "$owner/image-tag"
