import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { expect, test, vi } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";
import { createApp } from "../apps/public/app.js";

test("T4 • doze rotas privadas, aliases e SHA-256 do build", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const local = await lab(db);
  const api = await createApp(db);
  const { app, key, url } = await startAdmin(db, async () => ({
    sources: [],
    incidents: [],
  }));
  const browser = await chromium.launch();
  try {
    // Only remap ports for parallel CI. Fetch actual bundles from the two disposable sites.
    const send = globalThis.fetch;
    const calls: string[] = [];
    let fault = false;
    vi.stubGlobal("fetch", async (input: string, options: RequestInit) => {
      const target = new URL(input);
      const slot = ["4330", "4331"].indexOf(target.port);
      if (slot < 0 || target.hostname !== "127.0.0.1")
        throw Error("outside fixture");
      calls.push(input);
      if (fault && target.pathname.includes("/legacy/v1.0.0"))
        return new Response("same invalid bytes");
      if (fault && slot === 0) {
        if (target.pathname === "/bootstrap.js")
          return new Response("different");
        if (target.pathname === "/legacy.js") {
          return new Promise<Response>((_, reject) =>
            options.signal!.addEventListener(
              "abort",
              () => reject(options.signal!.reason),
              { once: true },
            ),
          );
        }
      }
      return send(local.urls[slot] + target.pathname, options);
    });
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
    });
    page.setDefaultTimeout(5000);
    const path = "/lab/endpoints";
    const headers = { Origin: url };
    expect((await api.inject({ method: "POST", url: path })).statusCode).toBe(
      404,
    );
    expect((await page.request.post(url + path, { headers })).status()).toBe(
      401,
    );
    await page.goto(url);
    await page.getByLabel("Chave local").fill(key);
    await page.getByText("Entrar").click();
    await page.getByRole("button", { name: "Configurações" }).click();
    expect((await page.request.post(url + path, { headers })).status()).toBe(
      403,
    );
    const csrf = (await (await page.request.get(url + "/report")).json()).csrf;
    const auth = { ...headers, "X-CSRF-Token": csrf };
    for (const options of [
      { params: { url: "https://outside.invalid" } },
      { data: { url: "https://outside.invalid" } },
    ]) {
      expect(
        (
          await page.request.post(url + path, { headers: auth, ...options })
        ).status(),
      ).toBe(400);
    }
    expect(calls).toHaveLength(0);
    await page
      .getByRole("button", { name: "Verificar endpoints" })
      .press("Enter");
    const panel = page.getByRole("region", { name: "Endpoints locais" });
    await panel.getByText("Quatro arquivos idênticos").nth(1).waitFor();
    expect(new Set(calls).size).toBe(12);
    for (const summary of await panel.locator("summary").all())
      await summary.click();
    expect(await panel.getByText("Íntegro", { exact: true }).count()).toBe(12);
    for (const name of ["bootstrap", "legacy"]) {
      const file = await readFile("dist/browser/" + name + "/v1.1.0.js");
      const hash = createHash("sha256").update(file).digest("hex");
      expect(
        await panel.getByText("SHA-256 · " + hash, { exact: true }).count(),
      ).toBe(4);
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    fault = true;
    const start = performance.now();
    await panel.getByRole("button", { name: "Verificar endpoints" }).click();
    await panel.getByText("Verificação incompleta").waitFor();
    expect(performance.now() - start).toBeGreaterThanOrEqual(1900);
    expect(await panel.getByText("Conteúdo divergente").count()).toBe(1);
    expect(
      await panel.getByText("Divergente do build", { exact: true }).count(),
    ).toBe(3);
    expect(
      await panel.getByText("Arquivo indisponível", { exact: true }).count(),
    ).toBe(1);
    expect(await panel.locator("summary .warning").count()).toBe(3);
    fault = false;
    await page.getByText("Sair").click();
    await page.getByLabel("Chave local").waitFor();
    expect(
      (await page.request.post(url + path, { headers: auth })).status(),
    ).toBe(401);
    expect(calls).toHaveLength(24);
    const login = await page.request.post(url + "/session", {
      headers,
      data: { key },
    });
    expect(login.status()).toBe(204);
    const next = (await (await page.request.get(url + "/report")).json()).csrf;
    const statuses = [];
    for (let n = 0; n < 11; n++) {
      const previous = calls.length;
      const status = (
        await page.request.post(url + path, {
          headers: { ...headers, "X-CSRF-Token": next },
        })
      ).status();
      statuses.push(status);
      if (status === 429) {
        expect(calls.length).toBe(previous);
        break;
      }
      expect(status).toBe(200);
    }
    expect(statuses.at(-1)).toBe(429);
  } finally {
    vi.unstubAllGlobals();
    await browser.close();
    await app.close();
    await api.close();
    await local.close();
    await db.end();
  }
}, 25000);
