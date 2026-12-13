import type { Pool, PoolClient } from "pg";

type Origin = { id: string; origin: string };

function validId(id: string) {
  return (
    typeof id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      id,
    )
  );
}

function labOrigin(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(value);
  return !!match && match[1] !== "80" && Number(match[1]) <= 65535;
}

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

async function withProject<T>(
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
