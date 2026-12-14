import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { createApp } from "./dist/apps/public/app.js";
import { startAdmin } from "./dist/apps/admin/server.js";
import { overview } from "./dist/apps/admin/overview.js";
import "./dist/apps/worker/index.js";
const integrity = JSON.parse(
  await readFile("dist/browser/integrity.json", "utf8"),
);
for (const component of ["bootstrap", "legacy"]) {
  for (const version of ["1.0.0", "1.1.0"]) {
    const bytes = await readFile(`dist/browser/${component}/v${version}.js`);
    assert.ok(bytes.length);
    assert.equal(
      createHash("sha256").update(bytes).digest("hex"),
      integrity[component][version],
    );
  }
}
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
