import type { Pool } from "pg";
import { labOrigin, validId } from "./origin-access.js";
import { ProjectConflictError } from "./projects.js";

export async function deleteProject(
  db: Pool,
  id: string,
  input: unknown,
  labInstallation: string,
): Promise<true | null> {
  if (!validId(id)) return null;
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Reflect.ownKeys(input).length !== 2 ||
    !Object.hasOwn(input, "confirmId") ||
    !Object.hasOwn(input, "revision")
  )
    throw new TypeError();
  const { confirmId, revision } = input as Record<string, unknown>;
  if (confirmId !== id || typeof revision !== "string" || !validId(revision))
    throw new TypeError();
  if (!validId(labInstallation)) throw new ProjectConflictError();
  const client = await db.connect();
  let discard = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    const {
      rows: [project],
    } = await client.query(
      "SELECT archived, revision, original_origin FROM public.projects WHERE id=$1 FOR UPDATE",
      [id],
    );
    if (!project) {
      await client.query("ROLLBACK");
      return null;
    }
    if (
      !project.archived ||
      project.revision !== revision.toLowerCase() ||
      !labOrigin(project.original_origin)
    )
      throw new ProjectConflictError();
    // Bloquear os dois pais da fila antes de verificar referências legadas.
    const installations = await client.query(
      "SELECT id FROM public.installations WHERE project_id=$1 ORDER BY id FOR UPDATE",
      [id],
    );
    if (
      installations.rows.some((row) => row.id === labInstallation.toLowerCase())
    )
      throw new ProjectConflictError();
    await client.query(
      "SELECT id FROM public.incidents WHERE project_id=$1 ORDER BY id FOR UPDATE",
      [id],
    );
    // O worker pode ter reservado a tarefa ou o alerta antes de ler o projeto.
    try {
      const jobs = await client.query(
        `SELECT j.status FROM public.jobs j JOIN public.installations s ON s.id=j.installation_id
       WHERE s.project_id=$1 ORDER BY j.id FOR UPDATE OF j NOWAIT`,
        [id],
      );
      if (jobs.rows.some((row) => row.status === "leased"))
        throw new ProjectConflictError();
      await client.query(
        `SELECT id FROM public.outbox WHERE incident_id IN
 (SELECT id FROM public.incidents WHERE project_id=$1) OR installation_id IN
 (SELECT id FROM public.installations WHERE project_id=$1) ORDER BY id FOR UPDATE NOWAIT`,
        [id],
      );
      await client.query(
        `SELECT a.outbox_id FROM public.notification_attempts a
       JOIN public.outbox o ON o.id=a.outbox_id
       JOIN public.incidents i ON i.id=o.incident_id
       WHERE i.project_id=$1 ORDER BY a.outbox_id FOR UPDATE OF a NOWAIT`,
        [id],
      );
    } catch (error) {
      if ((error as { code?: string }).code === "55P03")
        throw new ProjectConflictError();
      throw error;
    }
    const unsafe = await client.query(
      `SELECT 1 FROM public.outbox o
 JOIN public.incidents i ON i.id=o.incident_id
 LEFT JOIN public.installations s ON s.id=o.installation_id
 LEFT JOIN public.notification_attempts a ON a.outbox_id=o.id
 WHERE (i.project_id=$1 OR s.project_id=$1) AND
 (s.project_id<>i.project_id OR a.state IN ('pending','uncertain') OR
 (o.attempted_at IS NOT NULL AND o.sent_at IS NULL AND a.state IS DISTINCT FROM 'rejected')) LIMIT 1`,
      [id],
    );
    if (unsafe.rowCount) throw new ProjectConflictError();
    await client.query(
      "DELETE FROM public.outbox WHERE incident_id IN (SELECT id FROM public.incidents WHERE project_id=$1)",
      [id],
    );
    await client.query("DELETE FROM public.incidents WHERE project_id=$1", [
      id,
    ]);
    await client.query(
      "DELETE FROM public.observations WHERE installation_id IN (SELECT id FROM public.installations WHERE project_id=$1)",
      [id],
    );
    await client.query("DELETE FROM public.installations WHERE project_id=$1", [
      id,
    ]);
    await client.query("DELETE FROM public.pages WHERE project_id=$1", [id]);
    await client.query(
      "DELETE FROM public.authorized_paths WHERE project_id=$1",
      [id],
    );
    await client.query(
      "DELETE FROM public.authorized_origins WHERE project_id=$1",
      [id],
    );
    const deleted = await client.query(
      "DELETE FROM public.projects WHERE id=$1 AND archived AND revision=$2",
      [id, revision],
    );
    if (deleted.rowCount !== 1) throw new ProjectConflictError();
    await client.query("COMMIT");
    return true;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discard = true;
    }
    if ((error as { code?: string }).code === "40P01")
      throw new ProjectConflictError();
    throw error;
  } finally {
    client.release(discard);
  }
}
