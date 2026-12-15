import {
  isPageDestination,
  type PageDestination,
} from "../../packages/policies/checkout.js";
import {
  readProjectPercentages,
  writePercentages,
} from "./project-percentages.js";
import { parsePercentages } from "../../packages/analytics/percentages.js";
import type { Pool, PoolClient } from "pg";
import { labOrigin, validId, withProject } from "./origin-access.js";

export type Rule = {
  enabled: boolean;
  paused: boolean;
  destination: PageDestination | null;
};
type Policies = { page: Rule; conversion: Rule };
type Change = { revision: string; changedAt: string; policies: Policies };
export type ProjectPolicies = {
  revision: string;
  policies: Policies;
  history: Change[];
};
export class PolicyConflictError extends Error {}

function fields(input: unknown, keys: string[]) {
  if (
    !input ||
    typeof input !== "object" ||
    ![null, Object.prototype].includes(Object.getPrototypeOf(input)) ||
    Reflect.ownKeys(input).length !== keys.length
  )
    throw new TypeError();
  return keys.map((key) => {
    const d = Object.getOwnPropertyDescriptor(input, key);
    if (!d?.enumerable || !("value" in d)) throw new TypeError();
    return d.value as unknown;
  });
}
function parseRule(input: unknown, legacy = false): Rule {
  const [enabled, paused, destination] = fields(input, [
    "enabled",
    "paused",
    "destination",
  ]);
  if (
    typeof enabled !== "boolean" ||
    typeof paused !== "boolean" ||
    ((!isPageDestination(destination) ||
      (legacy && destination !== "/" && destination !== "/vendas")) &&
      destination !== null) ||
    (enabled && destination === null)
  )
    throw new TypeError();
  return { enabled, paused, destination };
}
function empty(): Rule {
  return { enabled: false, paused: false, destination: null };
}

export async function readProjectPolicies(
  db: Pool | PoolClient,
  id: string,
): Promise<ProjectPolicies | null> {
  if (!validId(id)) return null;
  const {
    rows: [row],
  } = await db.query<{
    original_origin: string;
    policies_saved: boolean;
    revision: string;
    history: Change[];
  }>(
    `SELECT p.original_origin,p.policies_saved,p.policy_revision AS revision, ARRAY(
 SELECT json_build_object('revision',h.revision,'changedAt',to_char(h.changed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
 'policies',json_build_object(
 'page',json_build_object('enabled',page_enabled,'paused',page_paused,'destination',page_destination),
 'conversion',json_build_object('enabled',conversion_enabled,'paused',conversion_paused,'destination',conversion_destination)))
 FROM public.policy_history h WHERE h.project_id=p.id ORDER BY h.id DESC LIMIT 25
 ) AS history FROM public.projects p WHERE p.id=$1`,
    [id],
  );
  if (!row || !labOrigin(row.original_origin)) return null;
  const { revision, history } = row;
  if (
    row.policies_saved !== Boolean(history.length) ||
    (history.length && history[0].revision !== revision)
  )
    throw Error("Revisão de política inconsistente.");
  return {
    revision,
    history,
    policies: history[0]?.policies ?? { page: empty(), conversion: empty() },
  };
}

export async function saveProjectPolicies(
  db: Pool,
  id: string,
  input: unknown,
): Promise<ProjectPolicies | null> {
  const [revision, policies] = fields(input, ["revision", "policies"]);
  if (typeof revision !== "string" || !validId(revision)) throw new TypeError();
  const [p, c] = fields(policies, ["page", "conversion"]);
  const page = parseRule(p),
    conversion = parseRule(c, true);
  return withProject(db, id, (client) =>
    writePolicies(client, id, revision, page, conversion),
  );
}

export async function writePolicies(
  client: PoolClient,
  id: string,
  revision: string,
  page: Rule,
  conversion: Rule,
) {
  const current = await readProjectPolicies(client, id);
  if (!current) return null;
  if (current.revision !== revision.toLowerCase())
    throw new PolicyConflictError();
  if (JSON.stringify(current.policies) === JSON.stringify({ page, conversion }))
    return current;
  await client.query(
    `WITH updated AS (
 UPDATE public.projects SET policies_saved=true,policy_revision=gen_random_uuid() WHERE id=$1 RETURNING id,policy_revision)
 INSERT INTO public.policy_history(project_id,revision,page_enabled,page_paused,page_destination,conversion_enabled,conversion_paused,conversion_destination)
 SELECT id,policy_revision,$2,$3,$4,$5,$6,$7 FROM updated`,
    [
      id,
      page.enabled,
      page.paused,
      page.destination,
      conversion.enabled,
      conversion.paused,
      conversion.destination,
    ],
  );
  return readProjectPolicies(client, id);
}

// One project lock protects both revisions. Only the requested action comes from the client.
export async function saveRedirect(db: Pool, id: string, input: unknown) {
  const [action, policyRevision, percentageRevision, rule, rates] = fields(
    input,
    ["action", "policyRevision", "percentageRevision", "rule", "rates"],
  );
  if (
    (action !== "page" && action !== "conversion") ||
    typeof policyRevision !== "string" ||
    !validId(policyRevision) ||
    typeof percentageRevision !== "string" ||
    !validId(percentageRevision)
  )
    throw new TypeError();
  return withProject(db, id, async (client) => {
    const config = await readProjectPolicies(client, id);
    const traffic = await readProjectPercentages(client, id);
    if (!config || !traffic) return null;
    let next: Rule;
    if (action === "page") next = parseRule(rule);
    else {
      const [enabled, paused] = fields(rule, ["enabled", "paused"]);
      // Schema 024 requires a legacy path when enabled. Only the individual
      // page_ctas mapping supplies the actual destination for a click.
      const destination =
        config.policies.conversion.destination ?? (enabled ? "/" : null);
      next = parseRule({ enabled, paused, destination }, true);
    }
    const percentages = parsePercentages({
      ...traffic.percentages,
      [action]: rates,
    });
    const policies = { ...config.policies, [action]: next };
    const updated = await writePolicies(
      client,
      id,
      policyRevision,
      policies.page,
      policies.conversion,
    );
    const saved = await writePercentages(
      client,
      id,
      percentageRevision,
      percentages,
    );
    if (!updated || !saved) throw Error("Projeto indisponível.");
    return { config: updated, traffic: saved };
  });
}
