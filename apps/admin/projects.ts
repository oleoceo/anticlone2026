import { parseCommercial } from "../../packages/admin/commercial.js";
import type { Pool } from "pg";

export type Project = {
  id: string;
  name: string;
  originalOrigin: string;
};
export type ListedProject = Project & {
  archived: boolean;
  alertsPaused: boolean;
  coverage: "none" | "unverified" | "partial" | "complete";
};
export type CreatedProject = Project & {
  description: string | null;
  revision: string;
  archived: boolean;
  alertsPaused: boolean;
  ticketCents: number | null;
  conversionBps: number | null;
};

export class ProjectConflictError extends Error {}

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function listProjects(db: Pool): Promise<ListedProject[]> {
  const result = await db.query<ListedProject>(
    `WITH sources AS (
       SELECT i.project_id,
              EXISTS(SELECT FROM public.observations o WHERE o.installation_id=i.id AND o.source='runtime') AS runtime,
              EXISTS(SELECT FROM public.observations o WHERE o.installation_id=i.id AND o.source='legacy') AS legacy
       FROM public.installations i
     ), coverage AS (
       SELECT project_id, CASE
         WHEN bool_and(runtime AND legacy) THEN 'complete'
         WHEN bool_or(runtime OR legacy) THEN 'partial'
         ELSE 'unverified' END AS state
       FROM sources GROUP BY project_id
     )
     SELECT p.id,p.archived, p.alerts_paused AS "alertsPaused", p.name, p.original_origin AS "originalOrigin", coalesce(c.state,'none') AS coverage
     FROM public.projects p LEFT JOIN coverage c ON c.project_id=p.id
     ORDER BY p.name,p.id`,
  );
  return result.rows;
}

function projectFields(rawName: unknown, rawDescription: unknown) {
  if (typeof rawDescription !== "string" || rawDescription.includes("\0"))
    throw new TypeError("Descrição inválida");
  const description = rawDescription.trim() || null;
  if (description && [...description].length > 500)
    throw new TypeError("Descrição inválida");
  const name = typeof rawName === "string" ? rawName.trim() : "";
  if (!name || [...name].length > 80 || name.includes("\0")) {
    throw new TypeError("Nome inválido");
  }

  return { name, description };
}

export async function createProject(
  db: Pool,
  input: unknown,
): Promise<CreatedProject> {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).some(
      (k) =>
        ![
          "name",
          "originalOrigin",
          "description",
          "ticket",
          "conversion",
        ].includes(k),
    ) ||
    !Object.hasOwn(input, "name") ||
    !Object.hasOwn(input, "originalOrigin") ||
    !("name" in input) ||
    !("originalOrigin" in input)
  ) {
    throw new TypeError("Projeto inválido");
  }

  const { name: rawName, originalOrigin } = input;
  const { ticketCents, conversionBps } = parseCommercial(
    "ticket" in input ? input.ticket : "",
    "conversion" in input ? input.conversion : "",
  );
  const rawDescription =
    Object.hasOwn(input, "description") && "description" in input
      ? input.description
      : "";
  const { name, description } = projectFields(rawName, rawDescription);

  if (
    typeof originalOrigin !== "string" ||
    !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(originalOrigin) ||
    !URL.canParse(originalOrigin) ||
    new URL(originalOrigin).origin !== originalOrigin
  ) {
    throw new TypeError("Origem inválida");
  }

  const result = await db.query<CreatedProject>(
    `INSERT INTO public.projects (id, name, original_origin, description,ticket_cents,conversion_bps)
     VALUES (gen_random_uuid(), $1, $2, $3,$4,$5)
     RETURNING id, name, description, revision, archived, alerts_paused AS "alertsPaused",ticket_cents AS "ticketCents", conversion_bps AS "conversionBps", original_origin AS "originalOrigin"`,
    [name, originalOrigin, description, ticketCents, conversionBps],
  );
  return result.rows[0];
}

export async function updateProject(
  db: Pool,
  id: string,
  input: unknown,
): Promise<CreatedProject | null> {
  if (typeof id !== "string" || !uuid.test(id)) return null;
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).some(
      (k) =>
        ![
          "name",
          "description",
          "revision",
          "ticket",
          "conversion",
          "alertsPaused",
        ].includes(k),
    ) ||
    !Object.hasOwn(input, "name") ||
    !Object.hasOwn(input, "description") ||
    !Object.hasOwn(input, "revision")
  ) {
    throw new TypeError("Projeto inválido");
  }

  const {
    name: rawName,
    description: rawDescription,
    revision,
  } = input as Record<string, unknown>;
  if (typeof revision !== "string" || !uuid.test(revision))
    throw new TypeError("Revisão inválida");
  const { name, description } = projectFields(rawName, rawDescription);

  const hasTicket = Object.hasOwn(input, "ticket");
  const paused =
    Object.hasOwn(input, "alertsPaused") && "alertsPaused" in input
      ? input.alertsPaused
      : undefined;
  if (paused !== undefined && typeof paused !== "boolean")
    throw new TypeError("Pausa inválida");
  const hasRate = Object.hasOwn(input, "conversion");
  const { ticketCents, conversionBps } = parseCommercial(
    hasTicket && "ticket" in input ? input.ticket : "",
    hasRate && "conversion" in input ? input.conversion : "",
  );
  const result = await db.query<CreatedProject>(
    `UPDATE public.projects
     SET name = $3, description = $4, ticket_cents=CASE WHEN $5 THEN $6 ELSE ticket_cents END, conversion_bps=CASE WHEN $7 THEN $8 ELSE conversion_bps END, alerts_paused=COALESCE($9,alerts_paused), revision = gen_random_uuid()
     WHERE id = $1 AND revision = $2 AND NOT archived
     RETURNING id, name, description, revision, archived, alerts_paused AS "alertsPaused",ticket_cents AS "ticketCents", conversion_bps AS "conversionBps", original_origin AS "originalOrigin"`,
    [
      id,
      revision,
      name,
      description,
      hasTicket,
      ticketCents,
      hasRate,
      conversionBps,
      paused ?? null,
    ],
  );
  if (result.rows.length) return result.rows[0];

  const existing = await db.query(
    "SELECT 1 FROM public.projects WHERE id = $1",
    [id],
  );
  if (existing.rowCount) throw new ProjectConflictError("Projeto já alterado");
  return null;
}
