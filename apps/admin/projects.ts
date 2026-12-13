import type { Pool } from "pg";

export type Project = {
  id: string;
  name: string;
  originalOrigin: string;
};

export async function listProjects(db: Pool): Promise<Project[]> {
  const result = await db.query<Project>(
    'SELECT id, name, original_origin AS "originalOrigin" FROM public.projects ORDER BY name, id',
  );
  return result.rows;
}

export async function createProject(
  db: Pool,
  input: unknown,
): Promise<Project> {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).length !== 2 ||
    !Object.hasOwn(input, "name") ||
    !Object.hasOwn(input, "originalOrigin") ||
    !("name" in input) ||
    !("originalOrigin" in input)
  ) {
    throw new TypeError("Projeto inválido");
  }

  const { name: rawName, originalOrigin } = input;
  const name = typeof rawName === "string" ? rawName.trim() : "";
  if (!name || [...name].length > 80 || name.includes("\0")) {
    throw new TypeError("Nome inválido");
  }

  if (
    typeof originalOrigin !== "string" ||
    !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(originalOrigin) ||
    !URL.canParse(originalOrigin) ||
    new URL(originalOrigin).origin !== originalOrigin
  ) {
    throw new TypeError("Origem inválida");
  }

  const result = await db.query<Project>(
    `INSERT INTO public.projects (id, name, original_origin)
     VALUES (gen_random_uuid(), $1, $2)
     RETURNING id, name, original_origin AS "originalOrigin"`,
    [name, originalOrigin],
  );
  return result.rows[0];
}
