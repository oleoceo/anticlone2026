import { listAlerts } from "../apps/admin/alerts.js";
import { listIncidents } from "../apps/admin/incidents.js";
import { listPages, setPagePaused } from "../apps/admin/pages.js";
import {
  readProjectPercentages,
  saveProjectPercentages,
} from "../apps/admin/project-percentages.js";
import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { lab } from "../apps/lab/index.js";
import { prepareExample } from "../apps/lab/preview-example.js";
import { closeResources } from "./close-resources.js";
test("T5 • preview valida regras independentes, pausa e alerta único na mesma sessão", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    await prepareExample(db, local);
    await prepareExample(db, local);
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const context = await browser.newContext({
      viewport: { width: 360, height: 740 },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    const [original, copy] = local.urls;
    async function verify(
      name: string,
      destination: string | RegExp,
      tab = page,
    ) {
      const [popup] = await Promise.all([
        tab.waitForEvent("popup"),
        tab.getByRole("button", { name }).click(),
      ]);
      try {
        await popup.waitForURL(
          typeof destination === "string"
            ? original + destination
            : copy + "/visit-test",
          { timeout: 5000 },
        );
        expect(await popup.evaluate(() => window.opener === null)).toBe(true);
        if (typeof destination === "string")
          expect(popup.url()).toBe(original + destination);
        else {
          expect(popup.url()).toBe(copy + "/visit-test");
          expect(await popup.locator("body").innerText()).toMatch(destination);
        }
      } finally {
        await popup.close();
      }
    }
    const landing = "/vendas?mode=manual",
      checkout = "/checkout/premium";
    for (const route of ["/", "/vendas"]) {
      const accepted = ["runtime", "legacy"].map((source) =>
        page.waitForResponse(
          (r) =>
            r.url() === local.endpoint &&
            r.request().method() === "POST" &&
            r.status() === 202 &&
            r.request().postDataJSON().source === source,
        ),
      );
      await page.goto(copy + route);
      await Promise.all(accepted);
      await local.drain();
      await verify("Testar página", landing);
      await verify("Testar CTA", checkout);
    }
    const { project } = local;
    const {
      rows: [links],
    } = await db.query(
      "SELECT count(session_hash)::int AS linked,count(DISTINCT session_hash)::int AS sessions FROM observations WHERE installation_id=$1",
      [local.id],
    );
    expect(links).toEqual({ linked: 4, sessions: 1 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    const saved = await readProjectPercentages(db, project);
    const off = { unknown: 0, referral: 0, organic: 0, paid: 0 };
    await saveProjectPercentages(db, project, {
      revision: saved!.revision,
      percentages: {
        page: { ...off, paid: 100 },
        conversion: { ...off, organic: 100 },
      },
    });
    const traffic = page.getByLabel("Tráfego sintético");
    await traffic.selectOption("paid");
    await verify("Testar página", landing);
    await verify("Testar CTA", /percentual deste tráfego é 0%/);
    await traffic.selectOption("organic");
    await verify("Testar página", /percentual deste tráfego é 0%/);
    await verify("Testar CTA", checkout);
    const target = (await listPages(db, project))!.find(
      (p) => p.path === "/vendas",
    )!;
    const paused = await setPagePaused(db, project, target.id, {
      revision: target.revision,
      paused: true,
    });
    await verify("Testar CTA", /ocorrência válida/);
    await traffic.selectOption("paid");
    await verify("Testar página", /ocorrência válida/);
    const sibling = await context.newPage();
    await sibling.goto(copy + "/?mode=manual");
    await sibling.getByLabel("Tráfego sintético").selectOption("paid");
    await verify("Testar página", landing, sibling);
    await sibling.close();
    await traffic.selectOption("organic");
    await setPagePaused(db, project, target.id, {
      revision: paused!.revision,
      paused: false,
    });
    await verify("Testar CTA", checkout);
    await local.drain();
    const incidents = await listIncidents(db, project);
    expect(incidents).toHaveLength(1);
    expect(incidents![0]).toMatchObject({
      runtime: 2,
      legacy: 2,
      closedAt: null,
      delivery: "Entregue localmente",
    });
    expect(await listAlerts(db, project)).toMatchObject([
      { incidentId: incidents![0].id, delivery: "Entregue localmente" },
    ]);
    expect(local.messages).toHaveLength(1);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
