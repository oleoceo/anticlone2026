import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { listAlerts } from "../apps/admin/alerts.js";
import { listIncidents } from "../apps/admin/incidents.js";
import { listPageCtas } from "../apps/admin/page-ctas.js";
import { listPages } from "../apps/admin/pages.js";
import { readProjectPercentages } from "../apps/admin/project-percentages.js";
import { readProjectPolicies } from "../apps/admin/project-policies.js";
import { lab } from "../apps/lab/index.js";
import { prepareExample } from "../apps/lab/preview-example.js";
import { closeResources } from "./close-resources.js";

test("T5 • exemplo a 100% preserva as duas rotas e os três CTAs do original", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    await prepareExample(db, local);
    const {
      project,
      urls: [original],
    } = local;
    const rule = { enabled: true, paused: false, destination: "/vendas" };
    const all = { paid: 100, organic: 100, referral: 100, unknown: 100 };
    expect((await readProjectPolicies(db, project))?.policies).toEqual({
      page: rule,
      conversion: rule,
    });
    expect((await readProjectPercentages(db, project))?.percentages).toEqual({
      page: all,
      conversion: all,
    });
    const pages = await listPages(db, project);
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    const checkouts = [
      ["Checkout de teste →", "/checkout", "Checkout de teste"],
      ["Plano Básico", "/checkout/basico", "Checkout de teste · Plano Básico"],
      [
        "Plano Premium",
        "/checkout/premium",
        "Checkout de teste · Plano Premium",
      ],
    ] as const;
    for (const path of ["/", "/vendas"]) {
      const registered = pages?.find((p) => p.path === path);
      if (!registered) throw Error("Rota ausente no exemplo");
      expect(await listPageCtas(db, project, registered.id)).toMatchObject(
        checkouts.map(([, source]) => ({
          source,
          destination: source === "/checkout" ? "/checkout/premium" : source,
        })),
      );
      for (const [name, source, body] of checkouts) {
        const accepted = ["runtime", "legacy"].map((sourceName) =>
          page.waitForResponse(
            (r) =>
              r.url() === local.endpoint &&
              r.request().method() === "POST" &&
              r.status() === 202 &&
              r.request().postDataJSON().source === sourceName,
          ),
        );
        await Promise.all([page.goto(original + path), ...accepted]);
        expect(page.url()).toBe(original + path);
        expect(await page.locator("h1").innerText()).toBe("Página original");
        expect(await page.locator("#visit-test").count()).toBe(0);
        const link = page.getByRole("link", { name, exact: true });
        expect(await link.getAttribute("href")).toBe(source);
        await link.click();
        await page.waitForURL(original + source);
        expect(await page.locator("body").innerText()).toBe(body);
      }
      expect(await local.drain()).toBe(false);
      expect(await listIncidents(db, project)).toEqual([]);
      expect(await listAlerts(db, project)).toEqual([]);
      expect(local.messages).toHaveLength(0);
    }
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
