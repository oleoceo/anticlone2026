import { serviceBinding, checkBinding } from "../shared/service-binding.js";
import { brevoTransport } from "./brevo.js";
import { setTimeout as wait } from "node:timers/promises";
import { checkConfigOnly } from "../shared/check-config.js";
import { localDatabase } from "../shared/local-db.js";
import { localConfig, checkInstallation } from "./local-config.js";
import { reconcileReceipts } from "./attempts.js";
import { processOne, deliverOne, LocalDeliveryError } from "./index.js";

async function main() {
  const checkOnly = checkConfigOnly();
  const { id, copy, port, homologation } = localConfig();
  const binding = serviceBinding(
    process.env.SERVICE_BINDING,
    id,
    copy,
    homologation,
  );
  const transport =
    process.env.WORKER_TRANSPORT === "brevo"
      ? brevoTransport(process.env)
      : port;
  const db = localDatabase();
  db.on("error", () => console.error("Conexão da fila indisponível."));
  let stopping = false;
  for (const signal of ["SIGTERM", "SIGINT"])
    process.on(signal, () => {
      stopping = true;
    });
  try {
    await checkBinding(db, binding);
    await checkInstallation(db, id, copy, "worker", homologation);
    if (typeof transport !== "number") {
      const schema =
        await db.query(`SELECT FROM pg_constraint WHERE conrelid='public.notification_attempts'::regclass
      AND conname='notification_attempts_recipient_check' AND convalidated
      AND pg_get_constraintdef(oid) LIKE '%''brevo''%'`);
      if (schema.rowCount !== 1) throw Error();
    }
    if (checkOnly) {
      console.log("OK");
      return;
    }
    await reconcileReceipts(db, { installation: id, origin: copy });
    console.log("Fila local pronta.");
    while (!stopping) {
      const processed = await processOne(
        db,
        id,
        copy,
        true,
        homologation ? binding : undefined,
      );
      if (stopping) break;
      let sent = false;
      try {
        sent = await deliverOne(db, id, transport, copy);
      } catch (error) {
        if (!(error instanceof LocalDeliveryError)) throw error;
        // A claim persisted before SMTP must never be reset for automatic retry.
        console.error("Entrega SMTP não confirmada.");
        await wait(1000);
      }
      await reconcileReceipts(db, { installation: id, origin: copy });
      if (!processed && !sent && !stopping) await wait(500);
    }
  } finally {
    await db.end();
  }
}
main().catch(() => {
  console.error("Fila local indisponível.");
  process.exitCode = 1;
});
