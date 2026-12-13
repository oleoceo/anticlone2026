import type { Pool } from "pg";

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function recordServedPage(
  db: Pool,
  installationId: string,
  origin: string,
  path: string,
  servedAt = new Date(),
): Promise<boolean> {
  if (
    (path !== "/" && path !== "/vendas") ||
    typeof installationId !== "string" ||
    !uuid.test(installationId) ||
    typeof origin !== "string"
  )
    return false;

  const match = /^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})$/.exec(origin);
  if (!match || match[1] === "80" || Number(match[1]) > 65535) return false;

  const result = await db.query(
    `WITH eligible AS (
       SELECT p.id FROM public.installations i
       JOIN public.projects p ON p.id = i.project_id
       WHERE i.id = $1 AND NOT p.archived AND p.original_origin = $2
       FOR SHARE
     )
     INSERT INTO public.pages AS page
       (project_id, path, first_served_at, last_served_at)
     SELECT id, $3, $4, $4 FROM eligible
     ON CONFLICT (project_id, path) DO UPDATE SET
       first_served_at = LEAST(page.first_served_at, EXCLUDED.first_served_at),
       last_served_at = GREATEST(page.last_served_at, EXCLUDED.last_served_at)
     WHERE NOT page.archived`,
    [installationId, origin, path, servedAt],
  );
  return result.rowCount === 1;
}
