import {prepareExample} from "./preview-example.js";
import { startAdmin } from "../admin/server.js";
import { diagnostic } from "./diagnostic.js";
import { writeFile, rm } from "node:fs/promises";
import { Pool } from "pg";
import { lab } from "./index.js";
if (!process.env.DATABASE_URL) throw Error("use npm run preview:start");
const db = new Pool({
  connectionTimeoutMillis: 2000,
  statement_timeout: 5000,
  connectionString: process.env.DATABASE_URL,
});
db.on("error", () => console.error("Conexão indisponível"));
const local = await lab(db, true);
await prepareExample(db,local);
const admin = await startAdmin(
  db,
  () => diagnostic(db, local.id, local.urls[1]),
  4340,
  Date.now,
  local.testNotification,
  local.id,
  local.kit,
  local,
);
const keyPath = ".local/admin.key";
await rm(keyPath, { force: true });
await writeFile(keyPath, admin.key, { mode: 0o600, flag: "wx" });
let closing = false;
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    closing = true;
  });
console.log("Laboratório:", local.urls.join(" "));
while (!closing) {
  try {
    await local.drain();
  } catch {
    console.error("Falha no processamento local");
  }
  await new Promise((resolve) => setTimeout(resolve, 600));
}
try {
  await Promise.all([admin.app.close(), local.close()]);
} finally {
  await Promise.all([rm(keyPath, { force: true }), db.end()]);
}
