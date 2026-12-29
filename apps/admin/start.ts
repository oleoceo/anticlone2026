import { checkBinding, adminBinding } from "../shared/service-binding.js";
import { homologationOrigins } from "../shared/https-destination.js";
import { checkConfigOnly } from "../shared/check-config.js";
import { configureLogin } from "./credentials.js";
import { mkdir, open, unlink } from "node:fs/promises";
import { localDatabase } from "../shared/local-db.js";
import { assertLabSchema } from "../lab/startup.js";
import { startAdmin } from "./server.js";

async function main() {
  const checkOnly = checkConfigOnly();
  const homologation = homologationOrigins(process.env.HOMOLOGATION_ORIGINS);
  const binding = adminBinding(process.env.SERVICE_BINDING, homologation);
  const port = process.env.ADMIN_PORT ?? "4345";
  if (!/^(0|[1-9][0-9]{0,4})$/.test(port) || Number(port) > 65535)
    throw Error();
  const db = localDatabase();
  db.on("error", () => console.error("Conexão administrativa indisponível."));
  const keyPath = ".local/private-admin.key";
  const stop = new Promise<void>((resolve) => {
    for (const signal of ["SIGINT", "SIGTERM"])
      process.on(signal, () => resolve());
  });
  let admin: Awaited<ReturnType<typeof startAdmin>> | undefined;
  let ownsKey = false;
  async function checkReady() {
    if (binding) await checkBinding(db, binding);
    await assertLabSchema(db, "admin");
    // Plan only. Do not create projects, execute triggers or lock an existing row.
    await db.query(`
      EXPLAIN INSERT INTO public.projects
        (id,name,original_origin,description,ticket_cents,conversion_bps)
        VALUES (NULL,NULL,NULL,NULL,NULL,NULL);
      EXPLAIN UPDATE public.projects SET name=NULL,description=NULL,ticket_cents=NULL,
        conversion_bps=NULL,alerts_paused=NULL,archived=NULL,revision=NULL,
        policies_saved=NULL,policy_revision=NULL,protection_rates=NULL,percentage_revision=NULL
        WHERE false;
      EXPLAIN INSERT INTO public.pages (project_id,path) VALUES (NULL,NULL)
        ON CONFLICT (project_id,path) DO NOTHING;
      EXPLAIN UPDATE public.pages SET name=NULL,archived=NULL,paused=NULL,revision=NULL
        WHERE false;
      EXPLAIN INSERT INTO public.page_pause_history (project_id,page_id,revision,paused)
        VALUES (NULL,NULL,NULL,NULL);
      EXPLAIN INSERT INTO public.page_ctas (project_id,page_id,source)
        VALUES (NULL,NULL,NULL);
      EXPLAIN INSERT INTO public.cta_history (cta_id,name,destination)
        VALUES (NULL,NULL,NULL);
      EXPLAIN INSERT INTO public.policy_history
        (project_id,revision,page_enabled,page_paused,page_destination,
         conversion_enabled,conversion_paused,conversion_destination)
        VALUES (NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
    `);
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
  }
  try {
    await checkReady();
    const login = await configureLogin(process.env);
    if (checkOnly) {
      console.log("OK");
      return;
    }
    await mkdir(".local", { recursive: true, mode: 0o700 });
    admin = await startAdmin(
      db,
      null,
      Number(port),
      Date.now,
      undefined,
      undefined,
      undefined,
      undefined,
      login,
      checkReady,
      homologation,
      binding,
    );
    if (!login) {
      const file = await open(keyPath, "wx", 0o600);
      ownsKey = true;
      try {
        await file.writeFile(admin.key);
      } finally {
        await file.close();
      }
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
