import { configureLogin } from "../admin/credentials.js";
import { prepareExample } from "./preview-example.js";
import { startAdmin } from "../admin/server.js";
import { diagnostic } from "./diagnostic.js";
import { writeFile, rm } from "node:fs/promises";
import { Pool } from "pg";
import { lab } from "./index.js";
import { assertLabSchema } from "./startup.js";
import { writeSync } from "node:fs";

async function main() {
  const login = await configureLogin(process.env, "preview");
  const keyPath = ".local/admin.key";
  let closing = false;
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, () => {
      closing = true;
    });
  await rm(keyPath, { force: true });
  if (!process.env.DATABASE_URL) throw Error();
  const db = new Pool({
    connectionTimeoutMillis: 2000,
    statement_timeout: 5000,
    connectionString: process.env.DATABASE_URL,
  });
  db.on("error", () => console.error("Conexão indisponível"));

  const cleanup: (() => Promise<unknown>)[] = [
    () => rm(keyPath, { force: true }),
  ];
  try {
    await assertLabSchema(db);
    if (closing) return;
    const local = await lab(db, true);
    cleanup.push(() => local.close());
    if (closing) return;
    await prepareExample(db, local);
    const admin = await startAdmin(
      db,
      () => diagnostic(db, local.id, local.urls[1]),
      4340,
      Date.now,
      local.testNotification,
      local.id,
      local.kit,
      local,
      login,
    );

    cleanup.push(() => admin.app.close());
    if (closing) return;
    if (!login)
      await writeFile(keyPath, admin.key, { mode: 0o600, flag: "wx" });
    console.log("Laboratório:", local.urls.join(" "));
    while (!closing) {
      try {
        await local.drain();
      } catch {
        console.error("Falha no processamento local");
      }
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
  } finally {
    const results = await Promise.allSettled(
      cleanup.reverse().map(async (close) => close()),
    );
    await db.end();
    if (results.some((r) => r.status === "rejected")) throw Error();
  }
}
try {
  await main();
} catch {
  writeSync(2, "Falha na inicialização do laboratório.\n");
  process.exit(1);
}
