import { mkdir, open, unlink } from "node:fs/promises";
import { Pool } from "pg";
import { assertLabSchema } from "../lab/startup.js";
import { startAdmin } from "./server.js";

async function main() {
  const match =
    /^postgresql:\/\/([a-z_][a-z0-9_]{0,62}):([A-Za-z0-9_-]+)@127\.0\.0\.1:([1-9][0-9]{0,4})\/([a-z_][a-z0-9_]{0,62})$/.exec(
      process.env.DATABASE_URL ?? "",
    );
  const port = process.env.ADMIN_PORT ?? "4345";
  if (
    !match ||
    Number(match[3]) > 65535 ||
    !/^(0|[1-9][0-9]{0,4})$/.test(port) ||
    Number(port) > 65535
  )
    throw Error();
  const db = new Pool({
    host: "127.0.0.1",
    user: match[1],
    password: match[2],
    port: Number(match[3]),
    database: match[4],
    connectionTimeoutMillis: 2000,
    statement_timeout: 5000,
  });
  db.on("error", () => console.error("Conexão administrativa indisponível."));
  const keyPath = ".local/private-admin.key";
  const stop = new Promise<void>((resolve) => {
    for (const signal of ["SIGINT", "SIGTERM"])
      process.on(signal, () => resolve());
  });
  let admin: Awaited<ReturnType<typeof startAdmin>> | undefined;
  let ownsKey = false;
  try {
    await assertLabSchema(db);
    // Migration 030 extends both destination families, while 029 has the same columns.
    const constraints = await db.query(`
      SELECT FROM pg_catalog.pg_constraint c
      JOIN (VALUES
        ('public.policy_history'::regclass,'policy_history_page_destination_check','/pagina/'),
        ('public.cta_history'::regclass,'cta_history_destination_check','/oferta/'),
        ('public.execution_attempts'::regclass,'execution_attempts_check1','/pagina/'),
        ('public.execution_attempts'::regclass,'execution_attempts_check1','/oferta/')
      ) AS required(rel, name, prefix)
      ON c.conrelid=required.rel AND c.conname=required.name
      WHERE c.contype='c' AND c.convalidated
        AND strpos(pg_catalog.pg_get_constraintdef(c.oid),required.prefix)>0
    `);
    if (constraints.rowCount !== 4) throw Error();
    await mkdir(".local", { recursive: true, mode: 0o700 });
    admin = await startAdmin(db, null, Number(port));
    const file = await open(keyPath, "wx", 0o600);
    ownsKey = true;
    try {
      await file.writeFile(admin.key);
    } finally {
      await file.close();
    }
    console.log(admin.url);
    await stop;
  } finally {
    try {
      if (ownsKey) await unlink(keyPath);
    } finally {
      try {
        await admin?.app.close();
      } finally {
        await db.end();
      }
    }
  }
}
main().catch(() => {
  console.error("Falha ao iniciar ou encerrar o painel privado.");
  process.exitCode = 1;
});
