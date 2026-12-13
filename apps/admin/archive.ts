import type { Pool } from "pg";
import { ProjectConflictError } from "./projects.js";

type ArchiveState = { id: string; revision: string; archived: boolean };

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function setArchived(
  db: Pool,
  id: string,
  input: unknown,
): Promise<ArchiveState | null> {
  if (typeof id !== "string" || !uuid.test(id)) return null;
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Reflect.ownKeys(input).length !== 2 ||
    !Object.hasOwn(input, "revision") ||
    !Object.hasOwn(input, "archived")
  ) {
    throw new TypeError("Arquivamento inválido");
  }

  const { revision, archived } = input as Record<string, unknown>;
  if (typeof revision !== "string" || !uuid.test(revision))
    throw new TypeError("Revisão inválida");
  if (typeof archived !== "boolean")
    throw new TypeError("Arquivamento inválido");

  const result = await db.query<ArchiveState>(
    `UPDATE public.projects
     SET archived = $3, revision = gen_random_uuid()
     WHERE id = $1 AND revision = $2 AND archived <> $3
     RETURNING id, revision, archived`,
    [id, revision, archived],
  );
  if (result.rows.length) return result.rows[0];

  const existing = await db.query(
    "SELECT 1 FROM public.projects WHERE id = $1",
    [id],
  );
  if (existing.rowCount) throw new ProjectConflictError("Projeto já alterado");
  return null;
}
