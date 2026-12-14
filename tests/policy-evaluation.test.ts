import { expect, it } from "vitest";
import { Pool } from "pg";
import { lab } from "../apps/lab/index.js";
import { confirmedSession } from "./confirmed-session.js";
import { closeResources } from "./close-resources.js";
import { listPages, setPagePaused } from "../apps/admin/pages.js";
import { savePageCta } from "../apps/admin/page-ctas.js";
import {
  readProjectPolicies,
  saveProjectPolicies,
} from "../apps/admin/project-policies.js";
import {
  readProjectPercentages,
  saveProjectPercentages,
} from "../apps/admin/project-percentages.js";

it("T5 • combina ocorrência local, sessão vigente, cadastro e percentuais sem executar", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const {
      scope: { projectId },
      request,
    } = await confirmedSession(db, local);
    const input = {
      ...request,
      source: "/checkout" as const,
      signals: [],
      withinPageDeadline: true,
    };
    const page = (await listPages(db, projectId))!.find(
      (p) => p.path === request.path,
    )!;
    const first = await local.evaluate(input);
    expect(first?.page.blockers).toContain("inactive");
    const rule = { enabled: true, paused: false, destination: "/" };
    const policies = await saveProjectPolicies(db, projectId, {
      revision: (await readProjectPolicies(db, projectId))!.revision,
      policies: { page: rule, conversion: rule },
    });
    const rates = { paid: 0, organic: 0, referral: 0, unknown: 100 };
    const saved = await saveProjectPercentages(db, projectId, {
      revision: (await readProjectPercentages(db, projectId))!.revision,
      percentages: { page: rates, conversion: rates },
    });
    expect((await local.evaluate(input))?.conversion.blockers).toContain(
      "invalid_destination",
    );
    const cta = await savePageCta(db, projectId, page.id, {
      revision: null,
      name: "Plano",
      source: input.source,
      destination: "/checkout/premium",
    });
    const result = await local.evaluate(input);
    const selected = {
      eligible: true,
      selection: { selected: true, percentage: 100 },
      execution: "unconfirmed",
    };
    expect(result).toMatchObject({
      page: selected,
      conversion: selected,
      revisions: {
        page: page.revision,
        cta: cta!.revision,
        policies: policies!.revision,
        percentages: saved!.revision,
      },
    });
    expect(JSON.stringify(result)).not.toContain(request.sessionId);
    expect(
      await local.evaluate({ ...input, signals: [{ kind: "paid" }] }),
    ).toMatchObject({
      attribution: { category: "paid" },
      page: { eligible: false, blockers: ["disabled"] },
      conversion: { eligible: false, blockers: ["disabled"] },
    });
    expect(
      await local.evaluate({ ...input, withinPageDeadline: false }),
    ).toMatchObject({ page: { blockers: ["late"] }, conversion: selected });
    expect(
      (await local.evaluate({ ...input, signals: null }))?.conversion.blockers,
    ).toContain("unavailable");
    expect(
      (await local.evaluate({ ...input, source: "/checkout/basico" }))
        ?.conversion.eligible,
    ).toBe(false);
    expect(
      await local.evaluate({ ...input, sessionId: crypto.randomUUID() }),
    ).toBeNull();
    expect(
      await local.evaluate({ ...input, incidentId: crypto.randomUUID() }),
    ).toBeNull();
    await setPagePaused(db, projectId, page.id, {
      revision: page.revision,
      paused: true,
    });
    expect(await local.evaluate(input)).toBeNull();
  } finally {
    await closeResources(cleanup);
  }
});
