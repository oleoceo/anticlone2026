import { setTimeout as wait } from "node:timers/promises";
import { localDatabase } from "../shared/local-db.js";
import { labOrigin, validId } from "../admin/origin-access.js";
import { assertLabSchema } from "../lab/startup.js";
import { reconcileReceipts } from "./attempts.js";
import { processOne, deliverOne, LocalDeliveryError } from "./index.js";

async function main() {
  const id = process.env.WORKER_INSTALLATION_ID ?? "";
  const copy = process.env.WORKER_COPY_ORIGIN;
  const port = process.env.WORKER_SMTP_PORT ?? "";
  if (
    !validId(id) ||
    !labOrigin(copy) ||
    !/^[1-9][0-9]{0,4}$/.test(port) ||
    Number(port) > 65535
  )
    throw Error();
  const db = localDatabase();
  db.on("error", () => console.error("Conexão da fila indisponível."));
  let stopping = false;
  for (const signal of ["SIGTERM", "SIGINT"])
    process.on(signal, () => {
      stopping = true;
    });
  try {
    await assertLabSchema(db);
    const {
      rows: [project],
    } = await db.query(
      "SELECT original_origin FROM public.installations i JOIN public.projects p ON p.id=i.project_id WHERE i.id=$1",
      [id],
    );
    if (
      !labOrigin(project?.original_origin) ||
      project.original_origin === copy
    )
      throw Error();
    await reconcileReceipts(db, { installation: id, origin: copy });
    console.log("Fila local pronta.");
    while (!stopping) {
      const processed = await processOne(db, id, copy, true);
      if (stopping) break;
      let sent = false;
      try {
        sent = await deliverOne(db, id, Number(port), copy);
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
