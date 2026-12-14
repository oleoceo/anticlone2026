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
mkdir "$tmp/runtime"
tar -xzf "$tmp/lab.tar.gz" -C "$tmp/runtime"
cd "$tmp/runtime"
grep -Fxq "revision=$expected" BUILD
grep -Fxq 'profile=lab' BUILD
sha256sum --strict --quiet -c SHA256SUMS
test ! -e db/test.sql
test ! -e .local
test ! -e .env
npm ci --omit=dev --ignore-scripts --no-fund --no-audit --prefer-offline
DATABASE_URL="$restore_url" node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { Pool } from "pg";
import { createApp } from "./dist/apps/public/app.js";
import { startAdmin } from "./dist/apps/admin/server.js";
import { overview } from "./dist/apps/admin/overview.js";
import "./dist/apps/worker/index.js";
const db = new Pool({ connectionString: process.env.DATABASE_URL });
try {
  const database = await db.query("SELECT current_database() AS name");
  assert.equal(database.rows[0].name, "restore_check");
  const api = await createApp(db);
  try {
    const ready = await api.inject({ method: "GET", url: "/ready" });
    assert.equal(ready.statusCode, 200);
    assert.equal(ready.json().ready, true);
  } finally {
    await api.close();
  }
  const admin = await startAdmin(db, () => overview(db, null, 7));
  try {
    const headers = { host: new URL(admin.url).host };
    for (const url of ["/", "/admin.js", "/admin.css"]) {
      const asset = await admin.app.inject({ url, headers });
      assert.equal(asset.statusCode, 200);
      assert.ok(asset.body.length);
    }
    const response = await admin.app.inject({ url: "/report", headers });
    assert.equal(response.statusCode, 401);
    assert.ok(await overview(db, null, 7));
  } finally {
    await admin.app.close();
  }
} finally {
  await db.end();
}
JS
echo "Pacote local $expected validado após restauração."
sha256sum ../lab.tar.gz
