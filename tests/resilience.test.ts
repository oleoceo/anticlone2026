import { chromium, type Frame } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { lab } from "../apps/lab/index.js";

test("M3 #7 T2 • falhas de ingestão preservam a página e o checkout, file e srcdoc não coletam", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const l = await lab(db);
  const [original, copy] = l.urls;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    // Observa o fetch nativo, inclusive o cancelamento antes de qualquer navegação.
    await page.addInitScript((endpoint) => {
      const send = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        if (input !== endpoint) return send(input, init);
        const source = JSON.parse(String(init?.body)).source;
        const start = performance.now();
        try {
          const response = await send(input, init);
          document.documentElement.dataset[source] = await response
            .clone()
            .text();
          return response;
        } catch (error) {
          if (init?.signal?.aborted && performance.now() - start >= 2900)
            document.documentElement.dataset[source] = "timeout";
          throw error;
        }
      };
    }, l.endpoint);

    const posts: string[] = [];
    let stall = false;
    await page.route(l.endpoint, async (route) => {
      const request = route.request();
      posts.push(request.postDataJSON().source);
      if (stall) return; // Aguarda o aborto pelo cliente.
      await route.fulfill({
        status: 202,
        headers: { "Access-Control-Allow-Origin": original },
        contentType: "application/json",
        body: "{",
      });
    });

    for (const [url, title, result] of [
      [original, "Página original", "{"],
      [copy, "Cópia controlada", "timeout"],
    ]) {
      posts.length = 0;
      stall = result === "timeout";
      await page.goto(url);
      await page.waitForFunction(
        (value) => {
          const data = document.documentElement.dataset;
          return data.runtime === value && data.legacy === value;
        },
        result,
        { timeout: 7000 },
      );
      expect(posts.sort()).toEqual(["legacy", "runtime"]);
      expect(page.url()).toBe(url + "/");
      expect(await page.locator("h1").innerText()).toBe(title);
      const checkout = page.locator("section a");
      expect(await checkout.getAttribute("href")).toBe("/checkout");
      await checkout.click();
      await page.waitForURL(url + "/checkout");
      expect(await page.locator("body").innerText()).toBe("Checkout de teste");
    }

    // Módulos embutidos evitam um falso positivo por bloqueio CORS em file.
    const scripts = await Promise.all(
      ["bootstrap", "legacy"].map(async (name) => {
        const code = await readFile(
          "dist/browser/" + name + "/v1.1.0.js",
          "base64",
        );
        return `<script type="module">
          import { ${name} } from "data:text/javascript;base64,${code}";
          ${name}(...${JSON.stringify([l.id, l.endpoint, l.urls])});
          document.body.dataset.${name} = "done";
        </script>`;
      }),
    );
    const html =
      `<!doctype html><body><script>
      const nativeFetch = window.fetch.bind(window);
      window.fetch = (...args) => {
        document.body.dataset.collected = "true";
        return nativeFetch(...args);
      };
    </script>` + scripts.join("");
    async function verifyLocal(frame: Frame) {
      await frame
        .locator("body[data-bootstrap=done][data-legacy=done]")
        .waitFor({
          state: "attached",
          timeout: 5000,
        });
      expect(
        await frame.locator("body").getAttribute("data-collected"),
      ).toBeNull();
      expect(posts).toEqual([]);
    }

    posts.length = 0;
    // Reutiliza um arquivo local como documento inicial sem gravar fixtures.
    await page.goto(pathToFileURL("dist/browser/bootstrap/v1.1.0.js").href);
    await page.setContent(html);
    expect(new URL(page.url()).protocol).toBe("file:");
    await verifyLocal(page.mainFrame());

    await page.goto(original + "/checkout");
    const attached = page.waitForEvent("frameattached");
    await page.evaluate((content) => {
      const iframe = document.createElement("iframe");
      iframe.srcdoc = content;
      document.body.append(iframe);
    }, html);
    const frame = await attached;
    await verifyLocal(frame);
    expect(frame.url()).toBe("about:srcdoc");

    await l.drain();
    expect(await fetch(original + "/stats").then((r) => r.json())).toEqual({
      runtime: 0,
      legacy: 0,
      incidents: 0,
      emails: 0,
    });
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
    await l.close();
    await db.end();
  }
}, 30000);
