import type { Pool, PoolClient } from "pg";
export function validId(id: string) {
  return (
    typeof id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      id,
    )
  );
}

export function labOrigin(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(value);
  return !!match && match[1] !== "80" && Number(match[1]) <= 65535;
}

export async function withProject<T>(
  db: Pool,
  projectId: string,
  write: (client: PoolClient, original: string) => Promise<T>,
): Promise<T | null> {
  if (!validId(projectId)) return null;
  const client = await db.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    const { rows } = await client.query<{ original_origin: string }>(
      `SELECT original_origin FROM public.projects
       WHERE id = $1 AND NOT archived FOR UPDATE`,
      [projectId],
    );
    // Após esperar pelo bloqueio, a próxima consulta vê o commit anterior.
    const original = rows[0]?.original_origin;
    const result = labOrigin(original) ? await write(client, original) : null;
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function listAuthorizations(db: Pool, projectId: string) {
  if (!validId(projectId)) return null;
  const { rows } = await db.query<{
    rules: { id: string; origin: string; path: string | null }[];
  }>(
    `
   SELECT ARRAY(
     SELECT row_to_json(r) FROM (
       SELECT id,origin,NULL::text AS path FROM public.authorized_origins WHERE project_id=p.id
       UNION ALL
       SELECT id,origin,path FROM public.authorized_paths WHERE project_id=p.id
     ) r WHERE r.origin<>p.original_origin ORDER BY r.origin,r.path NULLS FIRST
   ) rules FROM public.projects p WHERE p.id=$1`,
    [projectId],
  );
  return rows[0]?.rules ?? null;
}
