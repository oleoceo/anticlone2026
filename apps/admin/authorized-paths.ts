import type { Pool } from "pg";

type AuthorizedPath = { id: string; origin: string; path: "/" | "/vendas" };

import { validId, labOrigin, withProject } from "./origin-access.js";
export async function listAuthorizedPaths(
  db: Pool,
  projectId: string,
): Promise<AuthorizedPath[] | null> {
  if (!validId(projectId)) return null;
  const { rows } = await db.query<{ paths: AuthorizedPath[] }>(
    `SELECT ARRAY(
       SELECT jsonb_build_object('id', a.id, 'origin', a.origin, 'path', a.path)
       FROM public.authorized_paths a
       WHERE a.project_id = p.id AND a.origin <> p.original_origin
       ORDER BY a.origin, a.path
     ) AS paths FROM public.projects p WHERE p.id = $1`,
    [projectId],
  );
  return rows[0]?.paths ?? null;
}

export async function addAuthorizedPath(
  db: Pool,
  projectId: string,
  input: unknown,
): Promise<AuthorizedPath | null> {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Reflect.ownKeys(input).length !== 2 ||
    !Object.hasOwn(input, "origin") ||
    !Object.hasOwn(input, "path") ||
    !("origin" in input) ||
    !("path" in input)
  )
    throw new TypeError("Rota inválida");
  const { origin, path } = input;
  if (!labOrigin(origin) || (path !== "/" && path !== "/vendas"))
    throw new TypeError("Rota inválida");

  return withProject(db, projectId, async (client, original) => {
    if (origin === original) throw new TypeError("Origem original do projeto");
    const params = [projectId, origin, path];
    const existing = await client.query<AuthorizedPath>(
      `SELECT id, origin, path FROM public.authorized_paths
       WHERE project_id = $1 AND origin = $2 AND path = $3`,
      params,
    );
    if (existing.rows.length) return existing.rows[0];
    const saved = await client.query<AuthorizedPath>(
      `INSERT INTO public.authorized_paths (project_id, origin, path)
       VALUES ($1, $2, $3) RETURNING id, origin, path`,
      params,
    );
    return saved.rows[0];
  });
}

export async function removeAuthorizedPath(
  db: Pool,
  projectId: string,
  id: string,
): Promise<boolean> {
  if (!validId(id)) return false;
  const removed = await withProject(db, projectId, async (client, original) => {
    const result = await client.query(
      `DELETE FROM public.authorized_paths
       WHERE project_id = $1 AND id = $2 AND origin <> $3`,
      [projectId, id, original],
    );
    return result.rowCount === 1;
  });
  return removed ?? false;
}
