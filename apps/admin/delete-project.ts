import { confirmation, lockDependencies, transaction } from "./deletion.js";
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
  const revision = confirmation(id, input);
  if (!validId(labInstallation)) throw new ProjectConflictError();
  return transaction(db, async (client) => {
    const {
      rows: [project],
    } = await client.query(
      "SELECT archived, revision, original_origin FROM public.projects WHERE id=$1 FOR UPDATE",
      [id],
    );
    if (!project) {
      return null;
    }
    if (
      !project.archived ||
      project.revision !== revision ||
      !labOrigin(project.original_origin)
    )
      throw new ProjectConflictError();
    await lockDependencies(client, id, labInstallation);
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
    return true as const;
  });
}
