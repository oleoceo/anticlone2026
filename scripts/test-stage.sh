#!/usr/bin/env bash
# Called from check-services.sh with disposable signing material.
set -euo pipefail
umask 077
tmp=${1:?}
sha=${2:?}
stage() {
  bash scripts/stage-services.sh "$tmp/public.pem" "$sha" "$1" "$2" "$3"
}
reject() {
  if stage "$@" > /dev/null 2>&1; then
    echo 'Instalação indevida.' >&2
    exit 1
  fi
}
archive="$tmp/services.tar.gz"
signature="$tmp/services.sig"
reject "$archive" "$tmp/other.sig" "$tmp/rejected"
test ! -e "$tmp/rejected"
mkdir "$tmp/invalid"
ln -s ../private.pem "$tmp/invalid/link"
tar -czf "$tmp/bad.tar.gz" -C "$tmp/invalid" link
node scripts/lab-signature.mjs sign-services "$tmp/private.pem" "$sha" "$tmp/bad.tar.gz" "$tmp/bad.sig"
reject "$tmp/bad.tar.gz" "$tmp/bad.sig" "$tmp/rejected"
test ! -e "$tmp/rejected"
ln -s "$tmp/unwritten" "$tmp/dangling"
reject "$archive" "$signature" "$tmp/dangling"
test -L "$tmp/dangling"
test ! -e "$tmp/unwritten"
mkdir "$tmp/previous"
echo preserved > "$tmp/previous/marker"
reject "$archive" "$signature" "$tmp/previous"
grep -Fxq preserved "$tmp/previous/marker"
test ! -e "$tmp/previous/BUILD"
if compgen -G "$tmp/.stage.*" >/dev/null; then exit 1; fi
digest=$(sha256sum < "$tmp/public.pem")
pin=${digest%% *}
wrong=0${pin:1}
if [[ $pin == "$wrong" ]]; then wrong=1${pin:1}; fi
check_pin() {
  local status=0
  bash scripts/stage-services.sh --trusted-key-sha256 "$1" "$tmp/public.pem" "$sha" "$archive" "$signature" "$tmp/rejected" > "$tmp/pin.out" 2> "$tmp/pin.err" || status=$?
  test "$status" -eq "$2"
  test ! -s "$tmp/pin.out"
  grep -Fxq "$3" "$tmp/pin.err"
  test ! -e "$tmp/rejected"
  if compgen -G "$tmp/.stage.*" >/dev/null; then exit 1; fi
}
check_pin "$wrong" 1 'Chave pública diferente da referência autorizada.'
check_pin "${pin:1}" 2 'Referência SHA-256 da chave pública inválida.'
check_pin '' 2 'Referência SHA-256 da chave pública inválida.'
bash scripts/stage-services.sh --trusted-key-sha256 "$pin" "$tmp/public.pem" "$sha" "$archive" "$signature" "$tmp/services"
