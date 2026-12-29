import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { expect, test } from "vitest";

test("T4 • cópia HTTPS fora do par mantém página e CTA nativos mesmo com módulos locais", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ serviceWorkers: "block" });
    const unknown = "https://unknown.pages.test";
    const allowed = ["https://original.pages.test", "https://copy.pages.test"];
    const assets = new Map<string, Buffer>();
    for (const part of ["bootstrap", "legacy"]) {
      for (const version of ["1.0.0", "1.1.0"]) {
        const file = part + "/v" + version + ".js";
        assets.set(
          unknown + "/assets/" + file,
          await readFile("dist/browser/" + file),
        );
      }
    }
    const unexpected: string[] = [];
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (url === unknown + "/")
        return route.fulfill({
          contentType: "text/html",
          body: '<a href="/checkout">Oferta</a>',
        });
      if (url === unknown + "/checkout")
        return route.fulfill({
          contentType: "text/plain",
          body: "Oferta local",
        });
      const body = assets.get(url);
      if (body) return route.fulfill({ contentType: "text/javascript", body });
      unexpected.push(route.request().method() + " " + url);
      return route.abort();
    });
    await page.goto(unknown + "/");
    for (const url of assets.keys()) {
      const name = url.includes("/bootstrap/") ? "bootstrap" : "legacy";
      const path = url.endsWith("1.0.0.js") ? "/v1/observations" : "/events";
      // Keep the native module import inside Chromium, outside the test runner transform.
      const args = JSON.stringify([
        randomUUID(),
        "https://scripts.example.test" + path,
        allowed,
      ]);
      await page.evaluate(
        `import(${JSON.stringify(url)}).then(mod=>mod[${JSON.stringify(name)}](...${args}))`,
      );
    }
    expect(page.url()).toBe(unknown + "/");
    expect(
      await page.evaluate(() => [localStorage.length, sessionStorage.length]),
    ).toEqual([0, 0]);
    await page.getByRole("link", { name: "Oferta" }).click();
    await page.waitForURL(unknown + "/checkout", { timeout: 3000 });
    expect(await page.locator("body").innerText()).toBe("Oferta local");
    expect(unexpected).toEqual([]);
  } finally {
    await browser.close();
  }
}, 15000);
