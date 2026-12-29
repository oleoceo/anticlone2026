#!/usr/bin/env bash
# Run from a trusted checkout. Writes an unsigned archive to stdout only.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
export GIT_NO_REPLACE_OBJECTS=1
if [[ $# != 1 || ! $1 =~ ^[0-9a-f]{40}$ ]]; then
  echo 'Informe a revisão completa aprovada.' >&2
  exit 2
fi
matches() {
  [[ ! -L $1 && -f $1 ]] && git show "$2:$1" | cmp -s - "$1"
}
if [[ $(git rev-parse --verify HEAD) != "$1" ]] ||
   ! matches scripts/package.sh "$1" ||
   ! matches scripts/build-services-offline.sh "$1"; then
  echo 'A revisão ou o empacotador não corresponde à referência.' >&2
  exit 1
fi
if [[ ${PACKAGE_CACHE:-} != /* || ! -d $PACKAGE_CACHE ]]; then
  echo 'Informe um cache npm preparado com caminho absoluto.' >&2
  exit 2
fi
# Keep user npm configuration and credentials outside the build environment.
home=$(mktemp -d)
trap 'rmdir "$home"' EXIT
env -i PATH="$PATH" HOME="$home" PACKAGE_CACHE="$PACKAGE_CACHE" \
  GIT_NO_REPLACE_OBJECTS=1 bash scripts/package.sh --services-local "$1"
