#!/usr/bin/env bash
set -euo pipefail
# Parse the complete lifecycle before starting services so edits cannot change a running script.
{
umask 077
mkdir -p .local
exec 9>.local/preview.lock
flock -n 9 || { echo 'Laboratório já ativo'; exit 1; }
echo "$$" >.local/preview.pid
export POSTGRES_PASSWORD="$(openssl rand -hex 20)"
id=$(docker run --rm -d -e POSTGRES_PASSWORD -p 127.0.0.1::5432 postgres:17-alpine)
cleanup(){
  rm -f .local/preview.pid
  if [[ -n ${child:-} ]]; then kill "$child" 2>/dev/null || true; wait "$child" || true; fi
  docker stop -t 2 "$id" >/dev/null
}
trap cleanup EXIT
trap 'exit 0' INT TERM
for i in {1..60}; do
  if docker exec "$id" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
for file in db/001.sql db/002.sql db/003.sql db/004.sql db/005.sql db/006.sql db/007.sql db/008.sql db/009.sql db/010.sql db/011.sql db/012.sql db/013.sql db/014.sql db/015.sql db/016.sql db/017.sql db/018.sql db/019.sql db/020.sql db/021.sql db/022.sql db/023.sql db/024.sql db/025.sql db/026.sql db/027.sql db/028.sql db/029.sql db/030.sql db/031.sql db/032.sql; do
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < "$file"
done
port=$(docker port "$id" 5432/tcp | cut -d: -f2)
export DATABASE_URL="postgresql://postgres:$POSTGRES_PASSWORD@127.0.0.1:$port/postgres"
node dist/apps/lab/start.js &
child=$!
wait "$child"
child=''
}
