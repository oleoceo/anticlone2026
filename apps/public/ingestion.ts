import { labOrigin, validId } from "../admin/origin-access.js";
import { assertLabSchema } from "../lab/startup.js";
import { localDatabase } from "../shared/local-db.js";
import { createApp } from "./app.js";

async function main() {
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
  const db = localDatabase();
  db.on("error", () => console.error("Conexão de ingestão indisponível."));
  const stop = new Promise<void>((resolve) => {
    for (const signal of ["SIGINT", "SIGTERM"])
      process.on(signal, () => resolve());
  });
  try {
    await assertLabSchema(db);
    const {
      rows: [row],
    } = await db.query(
      "SELECT i.project_id,p.original_origin FROM public.installations i JOIN public.projects p ON i.project_id=p.id WHERE i.id=$1 AND NOT p.archived",
      [installation],
    );
    const original = row?.original_origin;
    if (
      !labOrigin(original) ||
      original === copy ||
      Number(port) === Number(new URL(original).port)
    )
      throw Error();
    const app = await createApp(db, {
      installation,
      project: row.project_id,
      original,
      copy,
    });
    try {
      const url = await app.listen({ host: "127.0.0.1", port: Number(port) });
      if (url === original || url === copy) throw Error();
      console.log(url);
      await stop;
    } finally {
      await app.close();
    }
  } finally {
    await db.end();
  }
}
main().catch(() => {
  console.error("Ingestão local indisponível.");
  process.exitCode = 1;
});
