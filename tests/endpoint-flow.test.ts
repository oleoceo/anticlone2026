import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import type { EndpointSelection } from "../apps/admin/endpoint-selection.js";
import { lab } from "../apps/lab/index.js";

test("T4 • endpoints por fonte nas duas páginas controladas", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const admin = await startAdmin(
      db,
      async () => ({ sources: [], incidents: [] }),
      0,
      Date.now,
      local.testNotification,
      local.id,
    );
    cleanup.unshift(() => admin.app.close());
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
    });
    page.setDefaultTimeout(5000);
    const path = `${admin.url}/projects/${local.project}/installations/${local.id}/endpoints`;
    const { request } = page;
    const originHeaders = { Origin: admin.url };
    expect((await request.get(path)).status()).toBe(401);
    expect(
      (await request.post(path, { headers: originHeaders, data: {} })).status(),
    ).toBe(401);

    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    const editor = page.getByRole("region", {
      name: "Endpoints da instalação",
    });
    async function openEditor() {
      await page
        .getByRole("navigation", { name: "Principal" })
        .getByRole("button", { name: "Meus projetos" })
        .click();
      await page.getByLabel("Buscar projetos").fill(local.project);
      await page
        .getByRole("region", { name: "Lista de projetos" })
        .locator(".project")
        .click();
      await page
        .getByRole("tab", { name: "Instalação", exact: true })
        .press("Enter");
      await editor
        .getByRole("button", { name: "Ver endpoints da instalação" })
        .click();
    }
    const mode = editor.getByLabel("Modo dos endpoints");
    const shared = editor.getByLabel("Endpoint compartilhado");
    async function save() {
      await editor.getByRole("button", { name: "Salvar endpoints" }).click();
      await editor.getByText(/Endpoints salvos/).waitFor();
    }
    async function read(): Promise<EndpointSelection> {
      const response = await request.get(path);
      expect(response.status()).toBe(200);
      return response.json();
    }
    await openEditor();
    expect(await mode.inputValue()).toBe("shared");
    expect(await shared.inputValue()).toBe("default");
    const initial = await read();
    expect(initial).toEqual({
      mode: "shared",
      runtime: "default",
      legacy: "default",
      revision: expect.any(String),
    });
    const individual = { ...initial, mode: "individual", runtime: "alternate" };
    expect(
      (
        await request.post(path, { headers: originHeaders, data: individual })
      ).status(),
    ).toBe(403);
    const { csrf } = await (await request.get(admin.url + "/report")).json();
    const headers = { ...originHeaders, "X-CSRF-Token": csrf };
    expect(
      (
        await request.post(path, {
          headers,
          data: { ...initial, legacy: "alternate" },
        })
      ).status(),
    ).toBe(400);
    expect(await read()).toEqual(initial);

    const tab = await browser.newPage();
    tab.setDefaultTimeout(5000);
    const primary = new URL("/v1/observations", local.endpoint).href;
    const alternate = local.alternateEndpoint;
    async function checkPosts(runtime: string, legacy: string) {
      for (const origin of local.urls) {
        const posted = (source: string) =>
          tab.waitForResponse((response) => {
            const req = response.request();
            return (
              req.method() === "POST" && req.postDataJSON()?.source === source
            );
          });
        const [runtimeResponse, legacyResponse] = await Promise.all([
          posted("runtime"),
          posted("legacy"),
          tab.goto(origin + "/vendas"),
        ]);
        for (const [response, url] of [
          [runtimeResponse, runtime],
          [legacyResponse, legacy],
        ] as const) {
          expect(response.url()).toBe(url);
          expect(response.status()).toBe(202);
          expect(response.request().postDataJSON()).toMatchObject({
            installationId: local.id,
            origin,
          });
        }
      }
    }
    await checkPosts(primary, primary);
    await mode.selectOption("individual");
    const runtime = editor.getByLabel("Endpoint do Runtime");
    const legacy = editor.getByLabel("Endpoint do Legacy");
    await runtime.selectOption("alternate");
    expect(await legacy.inputValue()).toBe("default");
    await save();
    const saved = await read();
    expect(saved).toEqual({ ...individual, revision: expect.any(String) });
    expect(saved.revision).not.toBe(initial.revision);
    expect(
      (await request.post(path, { headers, data: initial })).status(),
    ).toBe(409);
    expect(await read()).toEqual(saved);
    await page.reload();
    await openEditor();
    expect(await mode.inputValue()).toBe("individual");
    expect(await runtime.inputValue()).toBe("alternate");
    expect(await legacy.inputValue()).toBe("default");
    await checkPosts(alternate, primary);

    await mode.selectOption("shared");
    expect(await shared.inputValue()).toBe("alternate");
    await save();
    const combined = await read();
    expect(combined).toEqual({
      mode: "shared",
      runtime: "alternate",
      legacy: "alternate",
      revision: expect.any(String),
    });
    expect(combined.revision).not.toBe(saved.revision);
    await checkPosts(alternate, alternate);
    const lock = await db.connect();
    try {
      await lock.query("BEGIN");
      await lock.query("LOCK TABLE installations IN ACCESS EXCLUSIVE MODE");
      const cached = await page.request.get(local.urls[0], { timeout: 3000 });
      expect((await cached.text()).split(alternate)).toHaveLength(3);
    } finally {
      await lock.query("ROLLBACK");
      lock.release();
    }
    await mode.selectOption("individual");
    await runtime.selectOption("default");
    await save();
    await checkPosts(primary, alternate);
    const current = await read();
    expect(
      (
        await request.post(path, {
          headers,
          data: { ...current, mode: "shared", legacy: "default" },
        })
      ).status(),
    ).toBe(200);
    await runtime.selectOption("alternate");
    await editor.getByText(/Há alterações não salvas/).waitFor();
    await editor.getByRole("button", { name: "Salvar endpoints" }).click();
    await page.getByText(/Os endpoints mudaram em outra sessão/).waitFor();
    expect(await runtime.inputValue()).toBe("alternate");
    expect(await editor.getByText(/Endpoints salvos/).count()).toBe(0);
    await editor.getByRole("button", { name: "Recarregar endpoints" }).click();
    await expect.poll(() => mode.inputValue()).toBe("shared");
    expect(await shared.inputValue()).toBe("default");
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
