#!/usr/bin/env bash
set -euo pipefail
npm run lint
npm run typecheck
npm test
npm run build
npm audit --audit-level=high
export POSTGRES_PASSWORD="$(openssl rand -hex 20)"
id=$(docker run --rm -d -e POSTGRES_PASSWORD -p 127.0.0.1::5432 postgres:17-alpine)
trap 'docker stop -t 2 "$id" >/dev/null' EXIT
for i in {1..60}; do
  if docker exec "$id" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
for file in db/001.sql db/001.sql db/002.sql db/002.sql db/003.sql db/003.sql db/test.sql; do
  docker exec -i "$id" psql -U postgres -v ON_ERROR_STOP=1 < "$file"
done
port=$(docker port "$id" 5432/tcp | cut -d: -f2)
export DATABASE_URL="postgresql://postgres:$POSTGRES_PASSWORD@127.0.0.1:$port/postgres"
npm run integration
