import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { expect, test } from "vitest";

const original = "https://original.exemplo.test";
const copy = "https://copia.exemplo.test";
const bootstrapOrigin = "https://scripts-a.exemplo.test";
const legacyOrigin = "https://scripts-b.exemplo.test";
const installationId = "3db23f22-3111-45eb-82d4-b2cf6d8167d1";

const files = new Map([
  ["/", ["index.html", "text/html"]],
  ["/checkout/", ["checkout/index.html", "text/html"]],
  ["/styles.css", ["styles.css", "text/css"]],
  ["/protection.js", ["protection.js", "text/javascript"]],
  ["/assets/hero.webp", ["assets/hero.webp", "image/webp"]],
  ["/assets/ritual.webp", ["assets/ritual.webp", "image/webp"]],
]);

test("landing responsiva invoca as duas fontes separadamente e mantém o CTA", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 360, height: 820 },
    });
    const called: {
      source: string;
      installationId: string;
      moduleOrigin: string;
    }[] = [];
    await page.exposeFunction("recordSource", (call: (typeof called)[number]) =>
      called.push(call),
    );
    const rejected: string[] = [];
    await page.route("**/*", async (route) => {
      const { origin, pathname } = new URL(route.request().url());
      if (origin === bootstrapOrigin || origin === legacyOrigin) {
        const source = origin === bootstrapOrigin ? "bootstrap" : "legacy";
        expect(pathname).toBe(`/assets/${source}/v1.2.0.js`);
        return route.fulfill({
          contentType: "text/javascript",
          headers: { "Access-Control-Allow-Origin": "*" },
          body: `export async function ${source}(installationId) {
            await globalThis.recordSource({source: "${source}", installationId, moduleOrigin: new URL(import.meta.url).origin});
            return true;
          }`,
        });
      }
      if (
        ![original, copy, "https://nao-autorizada.exemplo.test"].includes(
          origin,
        )
      ) {
        rejected.push(route.request().url());
        return route.abort();
      }
      if (pathname === "/protection-config.js") {
        return route.fulfill({
          contentType: "text/javascript",
          body:
            "export default " +
            JSON.stringify({
              installationId,
              version: "1.2.0",
              allowedOrigins: [original, copy],
              bootstrapOrigin,
              legacyOrigin,
            }),
        });
      }
      const file = files.get(pathname);
      if (!file) return route.fulfill({ status: 404 });
      return route.fulfill({
        contentType: file[1],
        body: await readFile(
          new URL("../landingpage/" + file[0], import.meta.url),
        ),
      });
    });

    for (const origin of [original, copy]) {
      called.length = 0;
      await page.goto(origin);
      await expect.poll(() => called.length).toBe(2);
      expect(called).toEqual(
        expect.arrayContaining([
          {
            source: "bootstrap",
            installationId,
            moduleOrigin: bootstrapOrigin,
          },
          {
            source: "legacy",
            installationId,
            moduleOrigin: legacyOrigin,
          },
        ]),
      );
      expect(await page.locator("h1").innerText()).toMatch(/Brilho que/);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(360);
      expect(
        await page
          .getByRole("img")
          .first()
          .evaluate((img) => (img as HTMLImageElement).naturalWidth),
      ).toBeGreaterThan(0);
      await page.getByRole("link", { name: "Quero meu ritual" }).click();
      expect(new URL(page.url()).pathname).toBe("/checkout/");
      expect(await page.locator("main").innerText()).toContain("Nenhum pedido");
    }

    called.length = 0;
    await page.goto("https://nao-autorizada.exemplo.test/");
    await page.getByRole("link", { name: "Quero por R$ 89,00" }).click();
    expect(new URL(page.url()).pathname).toBe("/checkout/");
    expect(called).toEqual([]);
    expect(rejected).toEqual([]);
  } finally {
    await browser.close();
  }
}, 20000);
