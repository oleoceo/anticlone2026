import type { Pool } from "pg";

type Origin = { id: string; origin: string };

import { validId, labOrigin, withProject } from "./origin-access.js";
export async function listOrigins(
  db: Pool,
  projectId: string,
): Promise<Origin[] | null> {
  if (!validId(projectId)) return null;
  const { rows } = await db.query<{ origins: Origin[] }>(
    `SELECT ARRAY(
       SELECT jsonb_build_object('id', a.id, 'origin', a.origin)
       FROM public.authorized_origins a
       WHERE a.project_id = p.id AND a.origin <> p.original_origin
       ORDER BY a.origin
     ) AS origins FROM public.projects p WHERE p.id = $1`,
    [projectId],
  );
  return rows[0]?.origins ?? null;
}

export async function addOrigin(
  db: Pool,
  projectId: string,
  input: unknown,
): Promise<Origin | null> {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Reflect.ownKeys(input).length !== 1 ||
    !Object.hasOwn(input, "origin") ||
    !("origin" in input)
  )
    throw new TypeError("Origem inválida");
  const { origin } = input;
  if (!labOrigin(origin)) throw new TypeError("Origem inválida");

  return withProject(db, projectId, async (client, original) => {
    if (origin === original) throw new TypeError("Origem original do projeto");
    const params = [projectId, origin];
    const existing = await client.query<Origin>(
      `SELECT id, origin FROM public.authorized_origins
       WHERE project_id = $1 AND origin = $2`,
      params,
    );
    if (existing.rows.length) return existing.rows[0];
    const saved = await client.query<Origin>(
      `INSERT INTO public.authorized_origins (project_id, origin)
       VALUES ($1, $2) RETURNING id, origin`,
      params,
    );
    return saved.rows[0];
  });
}

export async function removeOrigin(
  db: Pool,
  projectId: string,
  id: string,
): Promise<boolean> {
  if (!validId(id)) return false;
  const removed = await withProject(db, projectId, async (client, original) => {
    const result = await client.query(
      `DELETE FROM public.authorized_origins
       WHERE project_id = $1 AND id = $2 AND origin <> $3`,
      [projectId, id, original],
    );
    return result.rowCount === 1;
  });
  return removed ?? false;
}
