import { chromium, type Route } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • sessão ociosa expira e o novo login descarta o projeto da sessão anterior", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    let now = Date.now();
    const admin = await startAdmin(
      db,
      async () => ({ sources: [], incidents: [] }),
      0,
      () => now,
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
    await page.clock.install({ time: new Date(now) });
    await page.goto(admin.url);
    const key = page.getByLabel("Chave local");
    const enter = page.getByRole("button", { name: "Entrar", exact: true });
    const nav = page.getByRole("navigation", { name: "Principal" });
    const overview = page.getByRole("region", { name: "Visão geral" });
    const expired = page.getByText("Sessão expirada. Entre novamente.", {
      exact: true,
    });
    const search = page.getByLabel("Buscar projetos");
    const projects = nav.getByRole("button", { name: "Meus projetos" });
    async function login() {
      await key.fill(admin.key);
      await enter.click();
      await overview.locator(".metrics").waitFor();
      expect(await expired.count()).toBe(0);
    }
    async function advance(ms: number) {
      now += ms;
      await page.clock.fastForward(ms);
    }
    async function expire(remainingMs: number) {
      await advance(remainingMs);
      await expired.waitFor();
      await key.waitFor();
      await expect
        .poll(() => key.evaluate((el) => el === document.activeElement))
        .toBe(true);
      expect(await key.inputValue()).toBe("");
      expect(await enter.isEnabled()).toBe(true);
      expect(await nav.count()).toBe(0);
      expect(await overview.count()).toBe(0);
      expect(await search.count()).toBe(0);
    }

    await expect.poll(() => enter.isEnabled()).toBe(true);
    await page.route(
      admin.url + "/report",
      (route) => route.fulfill({ status: 401 }),
      { times: 1 },
    );
    await key.fill(admin.key);
    await enter.click();
    await expired.waitFor();
    await expect
      .poll(() => key.evaluate((el) => el === document.activeElement))
      .toBe(true);
    await page.route(
      admin.url + "/projects",
      (route) => route.fulfill({ status: 503 }),
      { times: 1 },
    );
    await key.fill(admin.key);
    await enter.click();
    await page
      .getByText("Não foi possível concluir a operação.", { exact: true })
      .waitFor();
    await advance(28 * 60_000);
    await login();
    await advance(29 * 60_000);
    expect(await overview.isVisible()).toBe(true);
    await expire(60_000);

    await login();
    await projects.click();
    await search.fill(local.project);
    const card = page
      .getByRole("region", { name: "Lista de projetos" })
      .getByRole("button")
      .filter({ hasText: local.project });
    const url = admin.url + "/projects/" + local.project;
    // O servidor responde na sessão válida. Só a entrega ao navegador fica pendente.
    let capture!: (route: Route) => void;
    const intercepted = new Promise<Route>((resolve) => {
      capture = resolve;
    });
    await page.route(url, capture, { times: 1 });
    await card.press("Enter");
    const route = await intercepted;
    const old = await route.fetch({ timeout: 5000 });
    expect(old.status()).toBe(200);
    expect((await old.json()).id).toBe(local.project);
    await expire(30 * 60_000);
    await login();

    await route.fulfill({ response: old });
    const delivered = await route.request().response();
    if (delivered) {
      expect(await delivered.finished()).toBeNull();
    } else {
      expect(route.request().failure()?.errorText).toContain("ERR_ABORTED");
    }
    // Aguarda a pintura após a resolução do fetch e a atualização do React.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    expect(await overview.isVisible()).toBe(true);
    expect(
      await nav
        .getByRole("button", { name: "Dashboard" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      await page.getByRole("tablist", { name: "Seções do projeto" }).count(),
    ).toBe(0);
    await projects.click();
    await search.waitFor();
    expect(await search.inputValue()).toBe("");
    expect(await expired.count()).toBe(0);
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
