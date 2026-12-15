import type { Pool } from "pg";
import { validId, labOrigin, withProject } from "./origin-access.js";
import {
  isCtaDestination,
  type CtaDestination,
  ctaPaths,
  type CtaPath,
} from "../../packages/policies/checkout.js";
export { ctaPaths, type CtaPath };
export type Cta = {
  id: string;
  revision: string;
  source: CtaPath;
  destination: CtaDestination;
  name: string;
};
export class CtaConflictError extends Error {}

function parse(input: unknown) {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Reflect.ownKeys(input).length !== 4 ||
    ![null, Object.prototype].includes(Object.getPrototypeOf(input))
  )
    throw new TypeError();
  const field = (key: string): unknown => {
    const d = Object.getOwnPropertyDescriptor(input, key);
    if (!d?.enumerable || !("value" in d)) throw new TypeError();
    return d.value;
  };
  const source = ctaPaths.find((path) => path === field("source"));
  const destination = field("destination");
  const revision = field("revision"),
    raw = field("name");
  if (
    !source ||
    !isCtaDestination(destination) ||
    typeof raw !== "string" ||
    (revision !== null && (typeof revision !== "string" || !validId(revision)))
  )
    throw new TypeError();
  const name = raw.trim().normalize("NFC");
  if (!name || [...name].length > 80 || name.includes("\0"))
    throw new TypeError();
  return {
    source,
    destination,
    name,
    revision: revision?.toLowerCase() ?? null,
  };
}

const latest = `SELECT c.id,c.source,h.revision,h.name,h.destination
 FROM public.page_ctas c LEFT JOIN LATERAL (
 SELECT revision,name,destination FROM public.cta_history WHERE cta_id=c.id ORDER BY seq DESC LIMIT 1
 ) h ON true WHERE c.project_id=$1 AND c.page_id=$2`;

export async function listPageCtas(
  db: Pool,
  projectId: string,
  pageId: string,
): Promise<Cta[] | null> {
  if (!validId(projectId) || !validId(pageId)) return null;
  const {
    rows: [row],
  } = await db.query<{ original_origin: string; items: Cta[] }>(
    `SELECT pr.original_origin,ARRAY(SELECT row_to_json(item) FROM (${latest} ORDER BY c.source COLLATE "C") item) AS items
 FROM public.pages p JOIN public.projects pr ON pr.id=p.project_id WHERE p.project_id=$1 AND p.id=$2`,
    [projectId, pageId],
  );
  if (!row || !labOrigin(row.original_origin)) return null;
  if (row.items.some((item) => !item.revision))
    throw Error("Histórico de CTA indisponível.");
  return row.items;
}

export async function savePageCta(
  db: Pool,
  projectId: string,
  pageId: string,
  input: unknown,
): Promise<Cta | null> {
  const { source, destination, name, revision } = parse(input);
  if (!validId(pageId)) return null;
  return withProject(db, projectId, async (client) => {
    const page = await client.query(
      "SELECT id FROM public.pages WHERE project_id=$1 AND id=$2 AND NOT archived FOR UPDATE",
      [projectId, pageId],
    );
    if (!page.rowCount) return null;
    const {
      rows: [current],
    } = await client.query<Cta>(latest + " AND c.source=$3", [
      projectId,
      pageId,
      source,
    ]);
    if (current && !current.revision)
      throw Error("Histórico de CTA indisponível.");
    if ((current?.revision ?? null) !== revision) throw new CtaConflictError();
    if (current && current.destination === destination && current.name === name)
      return current;
    const id =
      current?.id ??
      (
        await client.query<{ id: string }>(
          "INSERT INTO public.page_ctas(project_id,page_id,source) VALUES ($1,$2,$3) RETURNING id",
          [projectId, pageId, source],
        )
      ).rows[0].id;
    const {
      rows: [saved],
    } = await client.query<{ revision: string }>(
      "INSERT INTO public.cta_history(cta_id,name,destination) VALUES ($1,$2,$3) RETURNING revision",
      [id, name, destination],
    );
    return { id, source, destination, name, revision: saved.revision };
  });
}
