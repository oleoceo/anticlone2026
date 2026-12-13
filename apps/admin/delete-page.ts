import type { Pool } from "pg";
import { confirmation, lockDependencies, transaction } from "./deletion.js";
import { validId, labOrigin } from "./origin-access.js";
import { ProjectConflictError } from "./projects.js";

export async function deletePage(
  db: Pool,
  id: string,
  pageId: string,
  input: unknown,
  labInstallation: string,
): Promise<true | null> {
  if (!validId(id) || !validId(pageId)) return null;
  const revision = confirmation(pageId, input);
  if (!validId(labInstallation)) throw new ProjectConflictError();
  return transaction(db, async (client) => {
    const {
      rows: [project],
    } = await client.query(
      "SELECT archived,original_origin FROM public.projects WHERE id=$1 FOR UPDATE",
      [id],
    );
    if (!project) return null;
    const {
      rows: [page],
    } = await client.query(
      "SELECT archived,path,revision FROM public.pages WHERE project_id=$1 AND id=$2 FOR UPDATE",
      [id, pageId],
    );
    if (!page) return null;
    if (
      project.archived ||
      !labOrigin(project.original_origin) ||
      !page.archived ||
      page.revision !== revision
    )
      throw new ProjectConflictError();
    await lockDependencies(client, id, labInstallation);
    // A ligação histórica pode existir mesmo sem caminho no evento. Não apagar vínculos contraditórios.
    const evidence = await client
      .query<{
        incident_id: string;
        matches: boolean;
        mismatch: boolean;
      }>(
        `
 SELECT e.incident_id,
   (e.page_id IS NOT DISTINCT FROM $2::uuid OR COALESCE(o.payload->>'pagePath'=$3,false)) AS matches,
   ((e.page_id=$2 AND o.payload->>'pagePath'<>$3) OR
    (e.page_id<>$2 AND o.payload->>'pagePath'=$3)) AS mismatch
 FROM public.incident_evidence e JOIN public.observations o USING(installation_id,source,event_id)
 WHERE e.project_id=$1 FOR UPDATE OF e,o NOWAIT`,
        [id, pageId, page.path],
      )
      .catch((error: unknown) => {
        if ((error as { code?: string }).code === "55P03")
          throw new ProjectConflictError();
        throw error;
      });
    const incidents = new Set(
      evidence.rows.filter((row) => row.matches).map((row) => row.incident_id),
    );
    if (
      evidence.rows.some(
        (row) =>
          row.mismatch || (!row.matches && incidents.has(row.incident_id)),
      )
    )
      throw new ProjectConflictError();
    const ids = [...incidents];
    await client.query(
      "DELETE FROM public.outbox WHERE incident_id=ANY($1::uuid[])",
      [ids],
    );
    await client.query(
      `DELETE FROM public.observations o USING public.installations s
 WHERE s.project_id=$1 AND o.installation_id=s.id AND
 (o.payload->>'pagePath'=$3 OR EXISTS(SELECT 1 FROM public.incident_evidence e
 WHERE e.project_id=$1 AND e.page_id=$2 AND (e.installation_id,e.source,e.event_id)=(o.installation_id,o.source,o.event_id)))`,
      [id, pageId, page.path],
    );
    await client.query(
      "DELETE FROM public.incidents WHERE project_id=$1 AND id=ANY($2::uuid[])",
      [id, ids],
    );
    const result = await client.query(
      "DELETE FROM public.pages WHERE project_id=$1 AND id=$2 AND archived AND revision=$3",
      [id, pageId, revision],
    );
    if (result.rowCount !== 1) throw new ProjectConflictError();
    return true as const;
  });
}
