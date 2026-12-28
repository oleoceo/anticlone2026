import type { Pool } from "pg";
import { labOrigin, validId, withProject } from "./origin-access.js";
import { isIP } from "node:net";

export type HttpsPlan = {
  first: string;
  second: string;
  shared: boolean;
  main: number;
  extra: number;
  revision: string | null;
};
export class PlanConflict extends Error {}
export class InvalidHttpsPlan extends TypeError {
  constructor(readonly field: "first" | "second" | "both" | "plan") {
    super("invalid_https_plan");
  }
}
function normalize(value: unknown, field: "first" | "second") {
  if (
    typeof value !== "string" ||
    value.length > 512 ||
    !/^https:\/\/[a-z0-9.-]+(?::443)?(?:\/[a-z0-9._~/-]*)?$/i.test(value)
  )
    throw new InvalidHttpsPlan(field);
  // URL removes dot segments. Reject them before the operator's path changes.
  if (value.split("/").some((part) => part === "." || part === ".."))
    throw new InvalidHttpsPlan(field);
  const url = URL.parse(value);
  if (
    !url ||
    isIP(url.hostname) ||
    url.hostname.length > 253 ||
    url.hostname.endsWith(".localhost") ||
    !url.hostname.includes(".") ||
    url.hostname
      .split(".")
      .some((p) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(p)) ||
    url.href.length > 512
  )
    throw new InvalidHttpsPlan(field);
  return url.href;
}
const columns =
  "h.first_url AS first,h.second_url AS second,h.shared,h.main_target AS main,h.extra_target AS extra,h.revision";
export async function readPlan(db: Pool, project: string, id: string) {
  if (!validId(id) || !validId(project)) return null;
  const { rows } = await db.query(
    `SELECT p.original_origin,${columns} FROM public.installations i JOIN public.projects p ON p.id=i.project_id LEFT JOIN public.installation_https h ON h.project_id=i.project_id AND h.installation_id=i.id WHERE i.project_id=$1 AND i.id=$2`,
    [project, id],
  );
  if (!rows.length) return null;
  const { original_origin, ...plan } = rows[0];
  if (!labOrigin(original_origin)) return null;
  return plan.revision
    ? plan
    : {
        first: "",
        second: "",
        shared: true,
        main: 1,
        extra: 1,
        revision: null,
      };
}
export async function savePlan(
  db: Pool,
  project: string,
  id: string,
  input: unknown,
) {
  if (!validId(id)) return null;
  if (
    !input ||
    typeof input !== "object" ||
    Object.keys(input).length !== 6 ||
    Object.keys(input).sort().join(",") !==
      "extra,first,main,revision,second,shared"
  )
    throw new InvalidHttpsPlan("plan");
  const { first, second, main, extra, revision, shared } = input as HttpsPlan;
  const a = normalize(first, "first"),
    b = normalize(second, "second");
  if (a === b) throw new InvalidHttpsPlan("both");
  if (
    typeof shared !== "boolean" ||
    ![1, 2].includes(main) ||
    ![1, 2].includes(extra) ||
    (shared && main !== extra) ||
    (revision !== null && !validId(revision))
  )
    throw new InvalidHttpsPlan("plan");
  return withProject(db, project, async (client) => {
    const { rows } = await client.query(
      `SELECT h.revision FROM public.installations i LEFT JOIN public.installation_https h ON h.installation_id=i.id WHERE i.project_id=$1 AND i.id=$2`,
      [project, id],
    );
    if (!rows.length) return null;
    if (rows[0].revision !== revision) throw new PlanConflict();
    const saved = await client.query<HttpsPlan>(
      `INSERT INTO public.installation_https AS h(project_id,installation_id,first_url,second_url,shared,main_target,extra_target) VALUES($1,$2,$3,$4,$5,$6,$7)
 ON CONFLICT (installation_id) DO UPDATE SET first_url=excluded.first_url,second_url=excluded.second_url,shared=excluded.shared,main_target=excluded.main_target,extra_target=excluded.extra_target,revision=gen_random_uuid() RETURNING ${columns}`,
      [project, id, a, b, shared, main, extra],
    );
    return saved.rows[0];
  });
}
