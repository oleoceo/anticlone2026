import type { Pool } from "pg";

export type Page = {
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
       SELECT jsonb_build_object('id', p.id, 'path', p.path) ||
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
  const result = await db.query<{ id: string | null }>(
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
       RETURNING id
     )
     SELECT saved.id FROM eligible LEFT JOIN saved ON true`,
    [projectId, path],
  );
  const row = result.rows[0];
  if (!row) return null;
  if (row.id) return { id: row.id, path };

  // Um novo snapshot permite ler a página criada pela transação concorrente.
  const existing = await db.query<Page>(
    "SELECT id, path FROM public.pages WHERE project_id = $1 AND path = $2",
    [projectId, path],
  );
  return existing.rows[0] ?? null;
}
