import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";

test("T5 • contagem dinâmica só na aba original, sem envio", async () => {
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
    page.setDefaultTimeout(3500);
    const posts: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST") posts.push(r.url());
    });
    await page.goto(local.urls[0] + "/vendas?mode=manual");
    const status = page.locator("#live-counts");
    const check = async (counts: number[]) =>
      expect(await status.textContent()).toBe(
        ["/checkout", "/checkout/basico", "/checkout/premium"]
          .map((p, i) => p + " · " + counts[i])
          .join("\n"),
      );
    await check([1, 1, 1]);
    const toggle = page.getByRole("button", { name: "Exibir link extra" });
    await toggle.press("Enter");
    await check([2, 1, 1]);
    const link = page.locator("#live-example a");
    for (const href of [
      "/checkout/premium",
      "/checkout?x=1",
      "/checkout#x",
      "https://example.test/checkout",
    ]) {
      await link.evaluate((a, value) => a.setAttribute("href", value), href);
      await check([1, 1, href === "/checkout/premium" ? 2 : 1]);
    }
    await link.evaluate((a) => a.setAttribute("href", "/checkout/basico"));
    await check([1, 2, 1]);
    await toggle.press("Space");
    await check([1, 1, 1]);
    await toggle.press("Enter");
    await check([2, 1, 1]);
    await page.evaluate(() => {
      const base = document.createElement("base");
      base.href = "/";
      document.head.append(base);
    });
    expect(await status.textContent()).toContain("indisponível");
    expect(await link.count()).toBe(0);
    expect(await toggle.getAttribute("aria-pressed")).toBe("false");
    expect(await toggle.isDisabled()).toBe(true);
    await page.locator("base").evaluate((b) => b.remove());
    await check([1, 1, 1]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await page.goto(local.urls[1] + "/?mode=manual");
    expect(await status.count()).toBe(0);
    expect(posts).toEqual([]);
  } finally {
    await closeResources(cleanup);
  }
});
