import type { Pool } from "pg";

import { validId, withProject } from "./origin-access.js";
export type Page = {
  paused?: boolean;
  archived: boolean;
  name: string | null;
  revision: string;
  id: string;
  path: string;
  served?: { first: string; last: string };
};

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function pagePath(input: unknown): string {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Reflect.ownKeys(input).length !== 1 ||
    !Object.hasOwn(input, "path") ||
    !("path" in input)
  )
    throw new TypeError("Página inválida");

  const raw = input.path;
  if (typeof raw !== "string") throw new TypeError("Caminho inválido");
  const path = raw.trim().normalize("NFC");
  if (path === "/") return path;
  if (!path.startsWith("/") || [...path].length > 256)
    throw new TypeError("Caminho inválido");

  const body = path.endsWith("/") ? path.slice(1, -1) : path.slice(1);
  for (const segment of body.split("/")) {
    if (
      segment === "." ||
      segment === ".." ||
      !/^[\p{L}\p{N}._-]+$/u.test(segment)
    )
      throw new TypeError("Caminho inválido");
  }
  return path;
}

export async function listPages(
  db: Pool,
  projectId: string,
): Promise<Page[] | null> {
  if (typeof projectId !== "string" || !uuid.test(projectId)) return null;
  const result = await db.query<{ pages: Page[] }>(
    `SELECT ARRAY(
       SELECT jsonb_build_object('id', p.id, 'path', p.path, 'name',p.name,
         'revision',p.revision,'archived',p.archived) ||
         CASE WHEN p.paused THEN jsonb_build_object('paused',true) ELSE '{}'::jsonb END ||
         CASE WHEN p.first_served_at IS NULL THEN '{}'::jsonb ELSE
         jsonb_build_object('served',jsonb_build_object(
           'first', to_char(p.first_served_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
           'last', to_char(p.last_served_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
         )) END
       FROM public.pages p WHERE p.project_id = project.id
       ORDER BY p.path, p.id
     ) AS pages FROM public.projects project WHERE project.id = $1`,
    [projectId],
  );
  return result.rows[0]?.pages ?? null;
}

export async function createPage(
  db: Pool,
  projectId: string,
  input: unknown,
): Promise<Page | null> {
  if (typeof projectId !== "string" || !uuid.test(projectId)) return null;
  const path = pagePath(input);
  const result = await db.query<{ id: string | null; revision: string }>(
    `WITH eligible AS (
       SELECT id FROM public.projects
       WHERE id = $1 AND NOT archived
         AND original_origin ~ '^http://127[.]0[.]0[.]1:[1-9][0-9]{0,4}$'
         AND original_origin <> 'http://127.0.0.1:80'
         AND substring(original_origin FROM ':([0-9]{1,5})$')::int BETWEEN 1 AND 65535
       FOR SHARE
     ), saved AS (
       INSERT INTO public.pages (project_id, path)
       SELECT id, $2 FROM eligible
       ON CONFLICT (project_id, path) DO NOTHING
       RETURNING id, revision
     )
     SELECT saved.id, saved.revision FROM eligible LEFT JOIN saved ON true`,
    [projectId, path],
  );
  const row = result.rows[0];
  if (!row) return null;
  if (row.id)
    return {
      id: row.id,
      path,
      name: null,
      revision: row.revision,
      archived: false,
    };

  // Um novo snapshot permite ler a página criada pela transação concorrente.
  const existing = await db.query<Page>(
    `SELECT p.id, p.path, p.name, p.revision, p.archived,p.paused
     FROM public.pages p JOIN public.projects pr ON pr.id = p.project_id
     WHERE pr.id = $1 AND p.path = $2 AND NOT pr.archived AND NOT p.archived
     FOR SHARE`,
    [projectId, path],
  );
  const found = existing.rows[0];
  if (found && !found.paused) delete found.paused;
  return found ?? null;
}

export class PageConflictError extends Error {}

export async function editPage(
  db: Pool,
  projectId: string,
  pageId: string,
  input: unknown,
) {
  if (
    ![projectId, pageId].every((id) => typeof id === "string" && uuid.test(id))
  )
    return null;
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Reflect.ownKeys(input).length !== 2 ||
    !Object.hasOwn(input, "revision") ||
    !Object.hasOwn(input, "name") ||
    !("revision" in input) ||
    !("name" in input) ||
    typeof input.revision !== "string" ||
    !uuid.test(input.revision) ||
    typeof input.name !== "string"
  )
    throw new TypeError("Edição inválida");
  const name = input.name.trim().normalize("NFC");
  if ([...name].length > 80 || name.includes("\0"))
    throw new TypeError("Nome inválido");
  const { rows } = await db.query<{
    id: string;
    name: string | null;
    revision: string | null;
  }>(
    `WITH eligible AS (
       SELECT p.id,p.revision FROM public.projects pr JOIN public.pages p ON p.project_id=pr.id
       WHERE pr.id=$1 AND p.id=$2 AND NOT pr.archived AND (NOT p.archived OR p.revision<>$4)
         AND substring(pr.original_origin FROM '^http://127[.]0[.]0[.]1:([1-9][0-9]{0,4})$')::int BETWEEN 1 AND 65535
         AND pr.original_origin <> 'http://127.0.0.1:80'
       FOR SHARE OF pr FOR UPDATE OF p
     ), updated AS (
       UPDATE public.pages p SET name=$3, revision=gen_random_uuid()
       FROM eligible e WHERE p.id=e.id AND NOT p.archived AND e.revision=$4 AND p.revision=$4
       RETURNING p.id,p.name,p.revision
     )
     SELECT e.id,u.name,u.revision FROM eligible e LEFT JOIN updated u USING(id)`,
    [projectId, pageId, name || null, input.revision],
  );
  const row = rows[0];
  if (!row) return null;
  if (!row.revision) throw new PageConflictError();
  return { ...row, revision: row.revision };
}

export async function setPageArchived(
  db: Pool,
  projectId: string,
  pageId: string,
  input: unknown,
): Promise<Pick<Page, "id" | "archived" | "revision"> | null> {
  if (
    ![projectId, pageId].every((id) => typeof id === "string" && uuid.test(id))
  )
    return null;
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Reflect.ownKeys(input).length !== 2 ||
    !Object.hasOwn(input, "revision") ||
    !Object.hasOwn(input, "archived") ||
    !("revision" in input) ||
    !("archived" in input)
  )
    throw new TypeError("Arquivamento inválido");
  const { revision, archived } = input;
  if (
    typeof revision !== "string" ||
    !uuid.test(revision) ||
    typeof archived !== "boolean"
  )
    throw new TypeError("Arquivamento inválido");
  const { rows } = await db.query<{ id: string; revision: string | null }>(
    `WITH eligible AS (
       SELECT p.id,p.revision FROM public.projects pr JOIN public.pages p ON p.project_id=pr.id
       WHERE pr.id=$1 AND p.id=$2 AND NOT pr.archived
         AND substring(pr.original_origin FROM '^http://127[.]0[.]0[.]1:([1-9][0-9]{0,4})$')::int BETWEEN 1 AND 65535
         AND pr.original_origin <> 'http://127.0.0.1:80'
       FOR SHARE OF pr FOR UPDATE OF p
     ), updated AS (
       UPDATE public.pages p SET archived=$3, revision=gen_random_uuid()
       FROM eligible e WHERE p.id=e.id AND e.revision=$4 AND p.revision=$4
       RETURNING p.id,p.revision
     )
     SELECT e.id,u.revision FROM eligible e LEFT JOIN updated u USING(id)`,
    [projectId, pageId, archived, revision],
  );
  const row = rows[0];
  if (!row) return null;
  if (!row.revision) throw new PageConflictError();
  return { id: row.id, archived, revision: row.revision };
}

type Pause = { id: string; revision: string; paused: boolean };

export async function setPagePaused(
  db: Pool,
  projectId: string,
  pageId: string,
  input: unknown,
): Promise<Pause | null> {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Reflect.ownKeys(input).length !== 2
  )
    throw new TypeError();
  const revision = Object.getOwnPropertyDescriptor(input, "revision")?.value;
  const paused = Object.getOwnPropertyDescriptor(input, "paused")?.value;
  if (!validId(revision) || typeof paused !== "boolean") throw new TypeError();
  if (!validId(pageId)) return null;
  return withProject(db, projectId, async (client) => {
    const {
      rows: [page],
    } = await client.query<Pause>(
      "SELECT id,revision,paused FROM public.pages WHERE project_id=$1 AND id=$2 AND NOT archived FOR UPDATE",
      [projectId, pageId],
    );
    if (!page) return null;
    if (page.revision !== revision.toLowerCase()) throw new PageConflictError();
    if (page.paused === paused) return page;
    const {
      rows: [updated],
    } = await client.query<Pause>(
      `WITH changed AS (
 UPDATE public.pages SET paused=$3,revision=gen_random_uuid()
 WHERE project_id=$1 AND id=$2 RETURNING project_id,id,revision,paused)
 INSERT INTO public.page_pause_history(project_id,page_id,revision,paused)
 SELECT project_id,id,revision,paused FROM changed RETURNING page_id AS id,revision,paused`,
      [projectId, pageId, paused],
    );
    return updated;
  });
}
