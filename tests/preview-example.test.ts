import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { lab } from "../apps/lab/index.js";
import { prepareExample } from "../apps/lab/preview-example.js";
import { closeResources } from "./close-resources.js";
test("T5 • preview novo permite testar página e CTA com os valores iniciais", async () => {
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
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
    });
    page.setDefaultTimeout(5000);
    const [original, copy] = local.urls;
    for (const route of ["/", "/vendas"]) {
      const accepted = page.waitForResponse(
        (r) =>
          r.url() === local.endpoint &&
          r.request().method() === "POST" &&
          r.status() === 202,
      );
      await page.goto(copy + route);
      await accepted;
      await local.drain();
      for (const [name, path] of [
        ["Testar página", "/vendas?mode=manual"],
        ["Testar CTA", "/checkout/premium"],
      ]) {
        const [popup] = await Promise.all([
          page.waitForEvent("popup"),
          page.getByRole("button", { name }).click(),
        ]);
        await popup.waitForLoadState();
        expect(popup.url()).toBe(original + path);
        await popup.close();
      }
    }
  } finally {
    await closeResources(cleanup);
  }
}, 20000);
