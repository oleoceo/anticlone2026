import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";

test("T5 • FCP local coincide com o navegador e ausência não vira zero", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
    });
    page.setDefaultTimeout(4000);
    const allowed = new Set(
      local.urls.flatMap((origin) =>
        ["/stats", "/diagnostic", "/vendas?mode=manual", "/?mode=manual"].map(
          (path) => origin + path,
        ),
      ),
    );
    const requests: string[] = [];
    page.on("request", (r) => {
      if (r.method() !== "GET" || !allowed.has(r.url()))
        requests.push(r.method() + " " + new URL(r.url()).pathname);
    });
    for (const origin of local.urls) {
      await page.goto(origin + "/vendas?mode=manual");
      const status = page
        .getByRole("region", { name: "Renderização no navegador" })
        .getByRole("status");
      await status.filter({ hasText: /^[^0-9]*[0-9]+ ms$/ }).waitFor();
      const fcp = await page.evaluate(
        () =>
          performance.getEntriesByName("first-contentful-paint", "paint")[0]
            .startTime,
      );
      expect(await status.textContent()).toBe(
        "Primeiro conteúdo visível (FCP) · " + Math.round(fcp) + " ms",
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(0);
    }
    await page.addInitScript(() => {
      Object.defineProperty(window, "PerformanceObserver", {
        value: undefined,
      });
      Object.defineProperty(performance, "getEntriesByType", {
        value: () => [],
      });
    });
    await page.goto(local.urls[0] + "/?mode=manual");
    expect(await page.locator("#lab-paint").textContent()).toBe(
      "Medição indisponível.",
    );
    expect(requests).toEqual([]);
  } finally {
    await closeResources(cleanup);
  }
}, 20000);
