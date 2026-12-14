import { listPages } from "../apps/admin/pages.js";
import { savePageCta } from "../apps/admin/page-ctas.js";
import {
  readProjectPolicies,
  saveProjectPolicies,
} from "../apps/admin/project-policies.js";
import {
  readProjectPercentages,
  saveProjectPercentages,
} from "../apps/admin/project-percentages.js";
import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";
import { confirmedSession } from "./confirmed-session.js";

test("T5 • visita explícita na cópia consulta as políticas por ação", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const {
      scope: { projectId, original, copy, installationId },
      request,
    } = await confirmedSession(db, local);
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
    });
    page.setDefaultTimeout(4500);
    await page.goto(original + "/vendas?mode=manual");
    expect(await page.locator("#visit-test").count()).toBe(0);
    await page.goto(copy + "/vendas?mode=manual");
    const panel = page.getByRole("region", { name: "Visita de teste" });
    const visit = async (name: string) => {
      const [tab] = await Promise.all([
        page.waitForEvent("popup"),
        panel.getByRole("button", { name }).press("Enter"),
      ]);
      await tab.waitForLoadState();
      expect(await tab.evaluate(() => window.opener === null)).toBe(true);
      expect(tab.url()).not.toContain(request.sessionId);
      return tab;
    };
    await panel.getByRole("button", { name: "Testar página" }).press("Enter");
    await panel.getByText(/Sessão indisponível/).waitFor();
    await page.evaluate(
      ({ installationId, sessionId }) =>
        localStorage.setItem(
          "anticlone.session.v1." + installationId,
          JSON.stringify({ id: sessionId, lastActivity: Date.now() }),
        ),
      { installationId, sessionId: request.sessionId },
    );
    const blocked = await visit("Testar página");
    expect(await blocked.locator("body").innerText()).toContain(
      "política está desativada",
    );
    await blocked.close();
    const targetPage = (await listPages(db, projectId))!.find(
      (item) => item.path === request.path,
    )!;
    const rule = { enabled: true, paused: false, destination: "/" };
    await saveProjectPolicies(db, projectId, {
      revision: (await readProjectPolicies(db, projectId))!.revision,
      policies: { page: rule, conversion: rule },
    });
    const rates = { paid: 100, organic: 0, referral: 0, unknown: 100 };
    await saveProjectPercentages(db, projectId, {
      revision: (await readProjectPercentages(db, projectId))!.revision,
      percentages: { page: rates, conversion: rates },
    });
    await savePageCta(db, projectId, targetPage.id, {
      revision: null,
      name: "Plano",
      source: "/checkout",
      destination: "/checkout/premium",
    });

    await panel.getByLabel("Tráfego sintético").selectOption("paid");
    for (const [name, path] of [
      ["Testar página", "/?mode=manual"],
      ["Testar CTA", "/checkout/premium"],
    ]) {
      const tab = await visit(name);
      expect(tab.url()).toBe(original + path);
      await tab.close();
    }
    await panel.getByLabel("Tráfego sintético").selectOption("organic");
    const zero = await visit("Testar CTA");
    expect(await zero.locator("body").innerText()).toContain(
      "percentual deste tráfego é 0%",
    );
    await zero.close();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    const url = copy + "/visit-test";
    expect(
      (
        await page.request.post(url, {
          headers: { Origin: original },
          form: { action: "page" },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await page.request.post(url, {
          headers: { Origin: copy },
          form: { action: "page", destination: original },
        })
      ).status(),
    ).toBe(400);
    const probe = () =>
      page.request.post(url, {
        headers: { Origin: copy },
        form: {
          action: "page",
          source: "/checkout",
          path: request.path,
          sessionId: request.sessionId,
          traffic: "organic",
        },
      });
    for (let i = 0; i < 8; i++) expect((await probe()).status()).toBe(200);
    expect((await probe()).status()).toBe(429);
  } finally {
    await closeResources(cleanup);
  }
}, 20000);
