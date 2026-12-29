import { prepareHttpsOrigin } from "./https-origin.js";
import { serviceBinding, checkBinding } from "../shared/service-binding.js";
import { checkConfigOnly } from "../shared/check-config.js";
import { labOrigin, validId } from "../admin/origin-access.js";
import { assertRecoverySchema } from "../lab/startup.js";
import { localDatabase } from "../shared/local-db.js";
import { checkSessionWrites } from "./session-links.js";
import { createApp } from "./app.js";

async function main() {
  const checkOnly = checkConfigOnly();
  const installation = (
    process.env.INGESTION_INSTALLATION_ID ?? ""
  ).toLowerCase();
  const copy = process.env.INGESTION_COPY_ORIGIN;
  const port = process.env.INGESTION_PORT ?? "4310";
  if (
    !validId(installation) ||
    !labOrigin(copy) ||
    !/^(0|[1-9][0-9]{0,4})$/.test(port) ||
    Number(port) > 65535 ||
    Number(port) === Number(new URL(copy).port)
  )
    throw Error();
  const binding = serviceBinding(
    process.env.SERVICE_BINDING,
    installation,
    copy,
  );
  const db = localDatabase();
  db.on("error", () => console.error("Conexão de ingestão indisponível."));
  const stop = new Promise<void>((resolve) => {
    for (const signal of ["SIGINT", "SIGTERM"])
      process.on(signal, () => resolve());
  });
  async function checkReady() {
    await assertRecoverySchema(db);
    await db.query(`
      SELECT installation_id,source,event_id,payload,session_hash FROM public.observations LIMIT 0;
      SELECT installation_id,source,event_id FROM public.jobs LIMIT 0;
      EXPLAIN INSERT INTO public.jobs(installation_id,source,event_id) VALUES(NULL,NULL,NULL);
      EXPLAIN INSERT INTO public.observations(installation_id,source,event_id,payload,session_hash) VALUES(NULL,NULL,NULL,NULL,NULL);
      EXPLAIN UPDATE public.observations SET session_hash=NULL WHERE false;
      SELECT project_id,installation_id,origin,lookup_hash,session_hash,expires_at FROM public.active_session_links LIMIT 0;
      SELECT project_id,installation_id,origin,session_hash,expires_at FROM public.execution_attempts LIMIT 0;
    `);
    await checkSessionWrites(db);
  }
  try {
    await checkReady();
    await checkBinding(db, binding);
    const { original } = binding;
    const tls = await prepareHttpsOrigin(process.env, binding);
    const tlsPort = Number(process.env.INGESTION_TLS_PORT);
    if (
      Number(port) === Number(new URL(original).port) ||
      (tls &&
        tlsPort &&
        [
          Number(port),
          Number(new URL(original).port),
          Number(new URL(copy).port),
        ].includes(tlsPort))
    )
      throw Error();
    if (checkOnly) {
      console.log("OK");
      return;
    }
    const app = await createApp(db, { ...binding, checkReady });
    let secure: { port: number; close(): Promise<void> } | undefined;
    try {
      const url = await app.listen({ host: "127.0.0.1", port: Number(port) });
      if (url === original || url === copy) throw Error();
      secure = await tls?.listen(app);
      if (
        secure &&
        [original, copy].some(
          (site) => Number(new URL(site).port) === secure?.port,
        )
      )
        throw Error();
      console.log(url);
      if (secure) console.log(secure.port);
      await stop;
    } finally {
      try {
        await secure?.close();
      } finally {
        await app.close();
      }
    }
  } finally {
    await db.end();
  }
}
main().catch(() => {
  console.error("Ingestão local indisponível.");
  process.exitCode = 1;
});
