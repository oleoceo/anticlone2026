import type { Pool } from "pg";

export type ProjectDetails = {
  id: string;
  name: string;
  originalOrigin: string;
  installations: Array<{
    id: string;
    name: string | null;
    runtime: number;
    legacy: number;
  }>;
};

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function projectDetails(
  db: Pool,
  id: string,
): Promise<ProjectDetails | null> {
  if (typeof id !== "string" || !uuid.test(id)) return null;

  const result = await db.query<ProjectDetails>(
    `SELECT p.id, p.name, p.original_origin AS "originalOrigin",
            ARRAY(
              SELECT json_build_object(
                'id', i.id, 'name', i.name,
                'runtime', count(*) FILTER (WHERE o.source = 'runtime'),
                'legacy', count(*) FILTER (WHERE o.source = 'legacy')
              )
              FROM public.installations i
              LEFT JOIN public.observations o ON o.installation_id = i.id
              WHERE i.project_id = p.id
              GROUP BY i.id
              ORDER BY i.id
            ) AS installations
     FROM public.projects p
     WHERE p.id = $1`,
    [id],
  );
  return result.rows[0] ?? null;
}
