import type { Pool } from "pg";
import { evaluateLab } from "../../packages/policies/evaluate.js";
import {
  ctaPaths,
  type CtaPath,
  type CtaDestination,
} from "../../packages/policies/checkout.js";
import { readProjectPercentages } from "../admin/project-percentages.js";
import { readProjectPolicies } from "../admin/project-policies.js";
import { validIncidentScope, readIncidentSession } from "./incident-session.js";

type Request = Parameters<typeof readIncidentSession>[2] & {
  source: CtaPath;
  signals: unknown;
  withinPageDeadline: boolean;
};

// Internal lab diagnostics only. The scope is bound once by the running instance.
export function createPolicyReader(
  db: Pool,
  scope: Parameters<typeof readIncidentSession>[1],
) {
  return async ({
    incidentId,
    sessionId,
    path,
    source,
    signals,
    withinPageDeadline,
  }: Request) => {
    if (
      !ctaPaths.includes(source) ||
      !validIncidentScope(scope, { incidentId, sessionId, path })
    )
      return null;
    const { projectId, installationId, original, copy } = scope;
    const client = await db.connect();
    let discard = false;
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const {
        rows: [page],
      } = await client.query<{
        revision: string;
        cta_revision: string | null;
        destination: CtaDestination | null;
      }>(
        `
SELECT p.revision,h.revision AS cta_revision,h.destination FROM public.pages p
LEFT JOIN public.page_ctas c ON c.project_id=p.project_id AND c.page_id=p.id AND c.source=$3
LEFT JOIN LATERAL (SELECT revision,destination FROM public.cta_history WHERE cta_id=c.id ORDER BY seq DESC LIMIT 1) h ON true
WHERE p.project_id=$1 AND p.path=$2 AND NOT p.archived AND NOT p.paused AND p.first_served_at IS NOT NULL`,
        [projectId, path, source],
      );
      if (!page) return null;
      const config = await readProjectPolicies(client, projectId);
      const rates = await readProjectPercentages(client, projectId);
      const session = await readIncidentSession(client, scope, {
        incidentId,
        sessionId,
        path,
      });
      if (!config || !rates || !session) return null;
      const { policies } = config;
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
            destination: page.destination && original + page.destination,
          },
        },
        {
          projectId,
          installationId,
          origin: copy,
          authorizedSessionId: sessionId,
        },
        signals,
        withinPageDeadline,
      );
      return {
        ...result,
        preview: {
          page:
            result.page.eligible &&
            result.page.selection?.selected &&
            policies.page.destination
              ? original + policies.page.destination + "?mode=manual"
              : null,
          conversion:
            result.conversion.eligible &&
            result.conversion.selection?.selected &&
            page.destination
              ? original + page.destination
              : null,
        },
        checkedAt: new Date(session.checkedAtMs).toISOString(),
        revisions: {
          page: page.revision,
          cta: page.cta_revision,
          policies: config.revision,
          percentages: rates.revision,
        },
      };
    } finally {
      try {
        await client.query("ROLLBACK");
      } catch {
        discard = true;
      } finally {
        client.release(discard);
      }
    }
  };
}
