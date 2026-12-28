#!/usr/bin/env bash
# Prepare a new release without changing any running service or database.
set -euo pipefail
umask 077
if (( $# != 5 )) || [[ ! $2 =~ ^[0-9a-f]{40}$ ]]; then
  echo 'Uso: bash scripts/stage-services.sh CHAVE_PUBLICA SHA PACOTE ASSINATURA DIRETORIO_NOVO' >&2
  exit 2
fi
scripts=$(cd "$(dirname "$0")" && pwd -P)
target=$5
[[ ! -e $target && ! -L $target ]]
[[ $(node -p 'process.versions.node.split(".")[0]') == 24 ]]
parent=$(dirname -- "$target")
tmp=$(mktemp -d -- "$parent/.stage.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
mkdir "$tmp/release"
node "$scripts/lab-signature.mjs" verify-services "$1" "$2" "$3" "$4" > "$tmp/verified.tar.gz"
python3 -I - "$tmp/verified.tar.gz" "$tmp/release" <<'PY'
import pathlib
import shutil
import sys
import tarfile

root = pathlib.Path(sys.argv[2])
seen = set()
with tarfile.open(sys.argv[1], "r:gz") as archive:
    for member in archive:
        path = pathlib.PurePosixPath(member.name)
        if (not path.parts or path.is_absolute() or ".." in path.parts
                or path in seen or path.as_posix() != member.name):
            sys.exit("Caminho inválido no pacote.")
        seen.add(path)
        dest = root / path
        if member.isdir():
            dest.mkdir()
        elif member.isfile():
            with archive.extractfile(member) as src, dest.open("xb") as out:
                shutil.copyfileobj(src, out)
        else:
            sys.exit("Tipo de arquivo inválido no pacote.")
PY
node "$scripts/check-release.mjs" "$tmp/release" "$2"
(
  cd "$tmp/release"
  npm ci --omit=dev --ignore-scripts --no-fund --no-audit --prefer-offline
  sha256sum --strict --quiet -c SHA256SUMS
)
mv -Tn -- "$tmp/release" "$target"
test ! -e "$tmp/release"
