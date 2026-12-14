import type { Pool } from "pg";
import type { createPolicyReader } from "../lab/policy-evaluation.js";
import { ctaPaths } from "../../packages/policies/checkout.js";
import { validId } from "./origin-access.js";

export type LabEvaluator = {
  startTrial: ReturnType<
    typeof import("../lab/copy-trial.js").copyTrials
  >["start"];
  project: string;
  id: string;
  evaluate: ReturnType<typeof createPolicyReader>;
};
export type Outcome = NonNullable<
  Awaited<ReturnType<LabEvaluator["evaluate"]>>
>;

export async function diagnosePolicy(
  db: Pool,
  lab: LabEvaluator,
  body: unknown,
) {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length !== 6
  )
    return undefined;
  const { projectId, sessionId, source, path, traffic, withinPageDeadline } =
    body as Record<string, unknown>;
  const link = ctaPaths.find((p) => p === source);
  if (
    !link ||
    typeof projectId !== "string" ||
    !validId(projectId) ||
    typeof sessionId !== "string" ||
    !validId(sessionId) ||
    sessionId[14] !== "4" ||
    (path !== "/" && path !== "/vendas") ||
    typeof withinPageDeadline !== "boolean" ||
    typeof traffic !== "string" ||
    !["unavailable", "unknown", "organic", "paid", "referral"].includes(traffic)
  )
    return undefined;
  if (projectId.toLowerCase() !== lab.project) return null;
  const {
    rows: [incident],
  } = await db.query<{ id: string }>(
    "SELECT id FROM public.incidents WHERE project_id=$1 AND hostname='127.0.0.1' AND closed_at IS NULL LIMIT 1",
    [lab.project],
  );
  if (!incident) return null;
  return lab.evaluate({
    incidentId: incident.id,
    sessionId,
    path,
    source: link,
    withinPageDeadline,
    signals:
      traffic === "unavailable"
        ? null
        : traffic === "unknown"
          ? []
          : [{ kind: traffic }],
  });
}
