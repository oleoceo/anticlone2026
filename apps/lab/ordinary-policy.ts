import type { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { readProjectPercentages } from "../admin/project-percentages.js";
import { readProjectPolicies } from "../admin/project-policies.js";
import { sessionLookupHash } from "../public/session-links.js";
import { evaluateLab } from "../../packages/policies/evaluate.js";
import type { ExecutionDecision } from "../../packages/policies/execution.js";
import type {
  CtaPath,
  CtaDestination,
} from "../../packages/policies/checkout.js";
import type { createExecutionStore } from "./execution-store.js";
import { readIncidentSession } from "./incident-session.js";

export type OrdinarySignals =
  readonly { kind: "paid" | "organic" | "referral" }[] | null;

// Only evidence preceding this document can authorize it. All offers share
// the same database snapshot. No signal or destination comes from the form.
export async function ordinaryDecisions(
  db: Pool,
  scope: Parameters<typeof createExecutionStore>[1],
  path: ExecutionDecision["path"],
  sessionId: string,
  opened: string,
  signals: OrdinarySignals,
): Promise<ExecutionDecision[]> {
  const { projectId, installationId, original, copy } = scope;
  const client = await db.connect();
  let discard = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const {
      rows: [link],
    } = await client.query<{
      incident_id: string;
      session_hash: string;
      revision: string;
      page_id: string;
    }>(
      `
      SELECT i.id AS incident_id,s.session_hash,g.revision,g.id AS page_id
      FROM public.active_session_links s
      JOIN public.pages g ON g.project_id=s.project_id
      JOIN public.incidents i ON i.project_id=s.project_id
      WHERE s.project_id=$1 AND s.installation_id=$2 AND s.origin=$3 AND s.lookup_hash=$4
        AND g.path=$5 AND g.first_served_at IS NOT NULL AND NOT g.archived AND NOT g.paused
        AND i.hostname='127.0.0.1' AND i.closed_at IS NULL AND s.expires_at>statement_timestamp()
        AND EXISTS (SELECT FROM public.incident_evidence e
          JOIN public.observations o USING(installation_id,source,event_id)
          WHERE e.project_id=s.project_id AND e.incident_id=i.id AND e.installation_id=s.installation_id
            AND (e.page_id IS NULL OR e.page_id=g.id) AND o.session_hash=s.session_hash
            AND o.payload->>'origin'=s.origin AND o.payload->>'context'='http'
            AND o.payload->>'pagePath'=g.path AND o.received_at<$6::timestamptz)`,
      [
        projectId,
        installationId,
        copy,
        sessionLookupHash(projectId, installationId, copy, sessionId),
        path,
        opened,
      ],
    );
    if (!link) return [];
    const config = await readProjectPolicies(client, projectId);
    const rates = await readProjectPercentages(client, projectId);
    const { rows: offers } = await client.query<{
      source: CtaPath;
      destination: CtaDestination;
      revision: string;
    }>(
      `
      SELECT c.source,h.destination,h.revision FROM public.page_ctas c
      JOIN LATERAL (SELECT destination,revision FROM public.cta_history
        WHERE cta_id=c.id ORDER BY seq DESC LIMIT 1) h ON true
      WHERE c.project_id=$1 AND c.page_id=$2 ORDER BY c.source`,
      [projectId, link.page_id],
    );
    const session = await readIncidentSession(client, scope, {
      incidentId: link.incident_id,
      sessionId,
      path,
    });
    if (!config || !rates || !session) return [];
    const { policies } = config;
    const decisions: ExecutionDecision[] = [];
    const revisions = {
      page: link.revision,
      policies: config.revision,
      percentages: rates.revision,
    };
    const common = {
      projectId,
      installationId,
      origin: copy,
      original,
      path,
      sessionHash: link.session_hash,
      evaluatedAt: new Date(session.checkedAtMs).toISOString(),
      expiresAt: new Date(session.expiresAtMs).toISOString(),
    };
    for (const offer of [null, ...offers]) {
      const result = evaluateLab(
        {
          ...scope,
          archived: false,
          pagePaused: false,
          protectionPaused: false,
          authorizedRoute: false,
          confirmed: true,
          checkedAtMs: session.checkedAtMs,
          session: { id: sessionId, expiresAtMs: session.expiresAtMs },
          percentages: rates.percentages,
          page: {
            ...policies.page,
            destination:
              policies.page.destination && original + policies.page.destination,
          },
          conversion: {
            ...policies.conversion,
            destination: offer ? original + offer.destination : null,
          },
        },
        {
          projectId,
          installationId,
          origin: copy,
          authorizedSessionId: sessionId,
        },
        signals,
        true,
      );
      const outcome = offer ? result.conversion : result.page;
      const base = {
        ...common,
        attemptId: randomUUID(),
        category: result.attribution.category,
        eligible: outcome.eligible,
        selected: outcome.selection?.selected === true,
        percentage: outcome.selection?.percentage ?? null,
      };
      if (offer)
        decisions.push({
          ...base,
          action: "conversion",
          cta: offer.source,
          destination: offer.destination,
          revisions: { ...revisions, cta: offer.revision },
        });
      else if (policies.page.destination)
        decisions.push({
          ...base,
          action: "page",
          cta: null,
          destination: policies.page.destination,
          revisions: { ...revisions, cta: null },
        });
    }
    return decisions;
  } finally {
    try {
      await client.query("ROLLBACK");
    } catch {
      discard = true;
    }
    client.release(discard);
  }
}
