// Local T6 diagnostics only. Do not import the ingestion or lab lifecycle.
import Fastify from "fastify";
import { Pool } from "pg";
import { writeSync } from "node:fs";

function localPool(value: string | undefined) {
  // Parse a narrow loopback format without accepting connection overrides.
  const match =
    /^postgresql:\/\/([a-z_][a-z0-9_]{0,62}):([A-Za-z0-9_-]+)@127\.0\.0\.1:([1-9][0-9]{0,4})\/([a-z_][a-z0-9_]{0,62})$/.exec(
      value ?? "",
    );
  if (!match || Number(match[3]) > 65535) throw Error();
  const db = new Pool({
    host: "127.0.0.1",
    port: Number(match[3]),
    user: match[1],
    password: match[2],
    database: match[4],
    max: 2,
    connectionTimeoutMillis: 2000,
    statement_timeout: 3000,
    options: "-c default_transaction_read_only=on -c search_path=pg_catalog",
    ssl: false,
  });
  db.on("error", () => console.error("Conexão de diagnóstico indisponível."));
  return db;
}
async function check(db: Pool) {
  const result = await db.query(`
    SELECT 1 FROM public.recovery_generation
    WHERE singleton AND generation::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      AND current_setting('transaction_read_only') = 'on'
      AND NOT has_schema_privilege('public', 'CREATE')
      AND NOT EXISTS (
        SELECT FROM pg_class c
        WHERE c.relnamespace = 'public'::regnamespace
          AND CASE
            WHEN c.relkind = 'S' THEN has_sequence_privilege(c.oid, 'SELECT,USAGE,UPDATE')
            WHEN c.relkind IN ('r','p','v','m','f') THEN
              has_table_privilege(c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
              OR has_any_column_privilege(c.oid, 'INSERT,UPDATE')
            ELSE false
          END
      )
      AND NOT EXISTS (
        SELECT FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
        WHERE c.relnamespace = 'public'::regnamespace
          AND c.relkind IN ('r','p','v','m','f')
          AND a.attnum > 0 AND NOT a.attisdropped
          AND has_column_privilege(c.oid, a.attnum, 'SELECT')
          AND NOT (
            (c.relname = 'recovery_generation' AND a.attname IN ('singleton','generation'))
            OR (c.relname = 'observations' AND a.attname IN ('installation_id','source','event_id','received_at'))
            OR (c.relname = 'jobs' AND a.attname IN ('installation_id','source','event_id','status'))
          )
      )
      AND NOT EXISTS (SELECT installation_id, source, event_id, received_at FROM public.observations LIMIT 0)
      AND NOT EXISTS (SELECT installation_id, source, event_id, status FROM public.jobs LIMIT 0)
  `);
  if (result.rowCount !== 1) throw Error();
}
async function main() {
  const db = localPool(process.env.DATABASE_URL);
  const app = Fastify({ forceCloseConnections: true, bodyLimit: 4096 });
  let stop!: () => void;
  const stopped = new Promise<void>((resolve) => {
    stop = resolve;
  });
  let closing = false;
  for (const signal of ["SIGTERM", "SIGINT"])
    process.on(signal, () => {
      closing = true;
      stop();
    });
  try {
    await check(db);
    if (closing) return;
    app.addHook("onRequest", async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      if (request.method !== "GET" && request.method !== "HEAD")
        return reply.code(403).send({ error: "diagnostic_only" });
    });
    app.get("/live", async () => ({ live: true }));
    app.get("/ready", async (_, reply) => {
      try {
        await check(db);
        return { ready: true };
      } catch {
        return reply.code(503).send({ ready: false });
      }
    });
    app.setNotFoundHandler((_, reply) =>
      reply.code(404).send({ error: "not_found" }),
    );
    await app.listen({ host: "127.0.0.1", port: 4310 });
    await stopped;
  } finally {
    try {
      await app.close();
    } finally {
      await db.end();
    }
  }
}
try {
  await main();
} catch {
  writeSync(2, "Falha no diagnóstico local.\n");
  process.exitCode = 1;
}
