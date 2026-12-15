import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";

test("T5 • reconhecer um link do original só grava após Salvar CTA em 360 px", async () => {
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
      local.kit,
    );
    cleanup.unshift(() => admin.app.close());
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
      timezoneId: "America/Sao_Paulo",
    });
    page.setDefaultTimeout(5000);
    const paths = ["/checkout", "/checkout/basico", "/checkout/premium"];
    const original = await page.goto(local.urls[0] + "/vendas?mode=manual");
    expect(original?.status()).toBe(200);
    expect(
      await page
        .locator('a[href^="/checkout"]')
        .evaluateAll((links) =>
          links.map((link) => link.getAttribute("href")).sort(),
        ),
    ).toEqual(paths);

    // O laboratório registra a página no onResponse, depois de enviar o HTML.
    const lookup = async () =>
      (
        await db.query<{ id: string }>(
          "SELECT id FROM pages WHERE project_id=$1 AND path='/vendas' AND first_served_at IS NOT NULL",
          [local.project],
        )
      ).rows[0]?.id;
    await expect.poll(lookup).toBeTruthy();
    const pageId = await lookup();
    if (!pageId) throw Error("Página original ausente");
    const endpoint =
      admin.url + "/projects/" + local.project + "/pages/" + pageId + "/ctas";
    const discovery = endpoint + "/discovery";
    expect((await page.request.get(discovery)).status()).toBe(401);
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    const catalog = page.getByRole("region", { name: "Páginas originais" });
    const card = catalog.getByRole("article").filter({ hasText: pageId });
    const detected = card.getByRole("region", {
      name: "Links detectados no original",
    });
    const useLink = detected.getByRole("button", {
      name: "Usar link",
      exact: true,
    });
    const mapped = detected.getByText("Mapeado", { exact: true });
    const source = card.getByRole("combobox", {
      name: "Link da página",
      exact: true,
    });
    const posts: string[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST") posts.push(req.url());
    });

    async function openCtas() {
      await page.locator(".dashboard .metrics").waitFor();
      await page
        .getByRole("navigation", { name: "Principal" })
        .getByRole("button", { name: "Meus projetos" })
        .click();
      const projects = page.getByRole("region", { name: "Lista de projetos" });
      await projects.getByLabel("Buscar projetos").fill(local.project);
      await projects
        .getByRole("button")
        .filter({ hasText: local.project })
        .click();
      await page
        .getByRole("tab", { name: "Proteção", exact: true })
        .press("Enter");
      await page
        .getByRole("button", { name: /Configurar links de CTA/ })
        .click();
      await detected.waitFor();
    }

    async function checkWidth() {
      const overflow = await page.evaluate(
        () =>
          Math.max(
            document.body.scrollWidth,
            document.documentElement.scrollWidth,
          ) - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    }

    await openCtas();
    expect((await page.request.get(discovery + "?extra=1")).status()).toBe(400);
    const report = await page.request.get(discovery);
    expect(report.headers()["cache-control"]).toContain("no-store");
    expect(await report.json()).toEqual({
      checkedAt: expect.any(String),
      links: paths.map((source) => ({ source, count: 1 })),
    });
    await expect.poll(() => useLink.count()).toBe(3);
    expect(await mapped.count()).toBe(0);
    const links =
      (await detected.innerText()).match(
        /\/checkout(?:\/basico|\/premium)?/g,
      ) ?? [];
    expect([...links].sort()).toEqual(paths);
    await checkWidth();

    // O primeiro caminho pode coincidir com o valor inicial do seletor.
    const first = links[0];
    await source.selectOption(links[1]);
    await useLink.first().focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => source.inputValue()).toBe(first);
    expect(await mapped.count()).toBe(0);
    expect(await useLink.count()).toBe(3);
    expect(posts).toEqual([]);
    const before = await page.request.get(endpoint);
    expect(before.status()).toBe(200);
    expect(await before.json()).toEqual([]);
    await checkWidth();

    const name = "Plano local T5";
    await card
      .getByLabel("Destino oficial")
      .fill(local.urls[0] + "/oferta/plano-anual");
    await card.getByLabel("Nome do CTA", { exact: true }).fill(name);
    const [response] = await Promise.all([
      page.waitForResponse(
        (res) => res.url() === endpoint && res.request().method() === "POST",
      ),
      card
        .getByRole("button", { name: "Salvar CTA", exact: true })
        .press("Enter"),
    ]);
    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON()).toMatchObject({
      source: first,
      name,
      revision: null,
    });
    const saved = await response.json();
    expect(saved).toMatchObject({ source: first, name });
    async function checkMapped() {
      await mapped.waitFor();
      await detected
        .getByText("→ " + saved.destination, { exact: true })
        .waitFor();
      await detected
        .getByRole("button", { name: "Alterar destino" })
        .press("Enter");
      expect(await source.inputValue()).toBe(first);
      expect(
        await card
          .getByRole("textbox", { name: "Destino oficial", exact: true })
          .inputValue(),
      ).toBe(local.urls[0] + saved.destination);
      await card.getByRole("button", { name: "Cancelar edição" }).click();
      expect(await useLink.count()).toBe(2);
      await card.getByText(name, { exact: true }).waitFor();
      expect(posts).toEqual([endpoint]);
      await checkWidth();
    }
    await checkMapped();
    for (const width of [780, 1360, 360]) {
      await page.setViewportSize({ width, height: 740 });
      const badge = await mapped.boundingBox();
      const action = await detected
        .getByRole("button", { name: "Alterar destino" })
        .boundingBox();
      if (!badge || !action) throw Error("Mapeamento oculto");
      expect(badge.y + badge.height).toBeLessThanOrEqual(action.y);
      await checkWidth();
    }
    await page.reload();
    await openCtas();
    await checkMapped();
    const persisted = await page.request.get(endpoint);
    expect(persisted.status()).toBe(200);
    expect(await persisted.json()).toEqual([saved]);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
