import { Pool } from "pg";
import { expect, test } from "vitest";
import { diagnosePolicy } from "../apps/admin/policy-diagnostic.js";
import {
  readProjectPercentages,
  saveProjectPercentages,
} from "../apps/admin/project-percentages.js";
import { lab } from "../apps/lab/index.js";
import { prepareExample } from "../apps/lab/preview-example.js";
import { selectTrafficShare } from "../packages/analytics/traffic-selection.js";
import { closeResources } from "./close-resources.js";
import { confirmedSession } from "./confirmed-session.js";

test("T5 • diagnóstico de tráfego é determinístico e não grava eventos nem renova a sessão", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    await prepareExample(db, local);
    const { scope, request } = await confirmedSession(db, local);
    const { projectId, installationId, copy, original } = scope;
    const percentages = {
      page: { paid: 10, organic: 30, referral: 50, unknown: 70 },
      conversion: { paid: 80, organic: 60, referral: 40, unknown: 20 },
    };
    const current = await readProjectPercentages(db, projectId);
    if (!current) throw Error("Percentuais ausentes");
    const saved = await saveProjectPercentages(db, projectId, {
      revision: current.revision,
      percentages,
    });
    if (!saved) throw Error("Percentuais não gravados");
    const context = {
      projectId,
      installationId,
      origin: copy,
      authorizedSessionId: request.sessionId,
    };
    const diagnose = (traffic: string) =>
      diagnosePolicy(db, local, {
        projectId,
        sessionId: request.sessionId,
        path: request.path,
        source: "/checkout",
        traffic,
        withinPageDeadline: true,
      });
    async function snapshot() {
      const {
        rows: [row],
      } = await db.query(
        `SELECT
        (SELECT count(*)::int FROM public.observations WHERE installation_id=$1) AS observations,
        (SELECT count(*)::int FROM public.incident_evidence WHERE project_id=$2) AS evidence,
        (SELECT count(*)::int FROM public.outbox WHERE installation_id=$1) AS alerts,
        ARRAY(SELECT expires_at::text FROM public.active_session_links
          WHERE installation_id=$1 AND project_id=$2 ORDER BY expires_at) AS expirations`,
        [installationId, projectId],
      );
      return row;
    }
    const before = await snapshot();
    expect(before).toStrictEqual({
      observations: 1,
      evidence: 1,
      alerts: 1,
      expirations: [expect.any(String)],
    });
    for (const traffic of ["paid", "organic", "referral", "unknown"] as const) {
      const first = await diagnose(traffic);
      if (!first) throw Error("Diagnóstico ausente");
      expect(first.attribution.category).toBe(traffic);
      expect(first.revisions.percentages).toBe(saved.revision);
      for (const action of ["page", "conversion"] as const) {
        const selection = selectTrafficShare(
          percentages,
          context,
          action,
          traffic,
        );
        expect(first[action]).toMatchObject({
          eligible: true,
          blockers: [],
          selection,
          execution: "unconfirmed",
        });
        expect(first[action].selection?.percentage).toBe(
          percentages[action][traffic],
        );
        const destination =
          action === "page" ? "/vendas?mode=manual" : "/checkout/premium";
        expect(first.preview[action]).toBe(
          selection.selected ? original + destination : null,
        );
      }
      const repeat = await diagnose(traffic);
      expect(repeat).toMatchObject({
        page: first.page,
        conversion: first.conversion,
        preview: first.preview,
        attribution: first.attribution,
      });
    }
    const blocked = {
      eligible: false,
      blockers: ["unavailable"],
      selection: null,
      execution: "unconfirmed",
    };
    expect(await diagnose("unavailable")).toMatchObject({
      attribution: { category: "unavailable" },
      page: blocked,
      conversion: blocked,
      preview: { page: null, conversion: null },
    });
    expect(await diagnose("invalid")).toBeUndefined();
    expect(await snapshot()).toStrictEqual(before);
  } finally {
    await closeResources(cleanup);
  }
}, 15000);
