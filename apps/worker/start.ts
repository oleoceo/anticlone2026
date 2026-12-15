import { setTimeout as wait } from "node:timers/promises";
import { localDatabase } from "../shared/local-db.js";
import { localConfig, checkInstallation } from "./local-config.js";
import { reconcileReceipts } from "./attempts.js";
import { processOne, deliverOne, LocalDeliveryError } from "./index.js";

async function main() {
  const { id, copy, port } = localConfig();
  const db = localDatabase();
  db.on("error", () => console.error("Conexão da fila indisponível."));
  let stopping = false;
  for (const signal of ["SIGTERM", "SIGINT"])
    process.on(signal, () => {
      stopping = true;
    });
  try {
    await checkInstallation(db, id, copy);
    await reconcileReceipts(db, { installation: id, origin: copy });
    console.log("Fila local pronta.");
    while (!stopping) {
      const processed = await processOne(db, id, copy, true);
      if (stopping) break;
      let sent = false;
      try {
        sent = await deliverOne(db, id, port, copy);
      } catch (error) {
        if (!(error instanceof LocalDeliveryError)) throw error;
        // A claim persisted before SMTP must never be reset for automatic retry.
        console.error("Entrega local não confirmada.");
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
