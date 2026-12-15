import type { Pool } from "pg";
import { labOrigin, validId } from "../admin/origin-access.js";
import { assertLabSchema } from "../lab/startup.js";
export function localConfig(allowEphemeral = false) {
  const id = process.env.WORKER_INSTALLATION_ID ?? "";
  const copy = process.env.WORKER_COPY_ORIGIN;
  const mode = process.env.WORKER_TRANSPORT ?? "local";
  if (
    mode !== "local" &&
    (mode !== "brevo" ||
      allowEphemeral ||
      process.env.WORKER_SMTP_PORT !== undefined)
  )
    throw Error();
  const port = mode === "brevo" ? "587" : (process.env.WORKER_SMTP_PORT ?? "");
  if (
    !validId(id) ||
    !labOrigin(copy) ||
    (!(allowEphemeral && port === "0") && !/^[1-9][0-9]{0,4}$/.test(port)) ||
    Number(port) > 65535
  )
    throw Error();
  return { id, copy, port: Number(port) };
}
export async function checkInstallation(db: Pool, id: string, copy: string) {
  await assertLabSchema(db);
  const {
    rows: [project],
  } = await db.query(
    "SELECT original_origin FROM public.installations i JOIN public.projects p ON p.id=i.project_id WHERE i.id=$1",
    [id],
  );
  if (!labOrigin(project?.original_origin) || project.original_origin === copy)
    throw Error();
}
