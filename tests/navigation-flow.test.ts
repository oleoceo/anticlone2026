import { chromium, type Locator, type Page } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

async function checkWidth(page: Page, stage: string) {
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return (
      Math.max(root.scrollWidth, document.body.scrollWidth) - root.clientWidth
    );
  });
  expect(
    overflow,
    `${stage} a ${page.viewportSize()?.width} px`,
  ).toBeLessThanOrEqual(0);
}

async function checkMobileButtons(page: Page, nav: Locator) {
  const viewport = page.viewportSize();
  if (!viewport) throw Error("Viewport ausente");
  const root = page.locator("html");
  const originalStyle = await root.getAttribute("style");
  try {
    for (const width of [320, 360, 433]) {
      await page.setViewportSize({ ...viewport, width });
      for (const scale of ["100%", "200%"]) {
        await root.evaluate((el, size) => {
          el.style.fontSize = size;
        }, scale);
        const stage = `Navegação com fonte raiz de ${scale}`;
        await checkWidth(page, stage);
        const buttons = await nav.getByRole("button").evaluateAll((elements) =>
          elements.map((button) => {
            const rect = button.getBoundingClientRect();
            return {
              label: button.textContent,
              font: parseFloat(getComputedStyle(button).fontSize),
              left: rect.left,
              right: rect.right,
              available: button.clientWidth,
              required: button.scrollWidth,
            };
          }),
        );
        expect(buttons).toHaveLength(4);
        for (const button of buttons) {
          const context = `${stage} a ${width} px · ${button.label}`;
          expect(button.font, context).toBe(scale === "200%" ? 32 : 16);
          expect(button.left, context).toBeGreaterThanOrEqual(0);
          expect(button.right, context).toBeLessThanOrEqual(width);
          expect(button.available, context).toBeGreaterThan(0);
          expect(button.required, context).toBeLessThanOrEqual(
            button.available,
          );
        }
      }
    }
  } finally {
    await root.evaluate((el, style) => {
      if (style === null) el.removeAttribute("style");
      else el.setAttribute("style", style);
    }, originalStyle);
    await page.setViewportSize(viewport);
  }
}

async function expectFocus(target: Locator) {
  await target.waitFor();
  await expect
    .poll(() => target.evaluate((el) => el === document.activeElement))
    .toBe(true);
}

test("T4 • navegação principal e retorno por teclado em 360, 860 e 1440 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const incident = crypto.randomUUID();
    await db.query(
      "INSERT INTO incidents(id, project_id, hostname) VALUES ($1, $2, $3)",
      [incident, local.project, incident + ".test"],
    );
    await db.query(
      `WITH obs AS (INSERT INTO observations(installation_id,source,event_id,payload) SELECT $1,'runtime',gen_random_uuid(),'{}' FROM generate_series(1,51) RETURNING installation_id,source,event_id) INSERT INTO incident_evidence(project_id,incident_id,installation_id,source,event_id) SELECT $2,$3,obs.* FROM obs`,
      [local.id, local.project, incident],
    );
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

    for (const width of [360, 860, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 740 } });
      page.setDefaultTimeout(5000);
      await page.goto(admin.url);
      await page.getByLabel("Chave local").fill(admin.key);
      await page.getByRole("button", { name: "Entrar" }).click();

      const nav = page.getByRole("navigation", {
        name: "Principal",
        exact: true,
      });
      const area = (name: string) =>
        nav.getByRole("button", { name, exact: true });
      const overview = page.getByRole("region", { name: "Visão geral" });
      await overview.locator(".metrics").waitFor();
      for (const name of [
        "Dashboard",
        "Meus projetos",
        "Incidentes",
        "Configurações",
      ])
        await area(name).waitFor();
      await checkWidth(page, "Dashboard após login");
      expect(await nav.getByRole("button").count()).toBe(4);
      expect(await area("Dashboard").getAttribute("aria-pressed")).toBe("true");
      for (const button of await nav.getByRole("button").all()) {
        const size = await button.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el.lastChild!);
          return {
            lines: range.getClientRects().length,
            fits: el.scrollWidth <= el.clientWidth,
            height: el.clientHeight,
          };
        });
        expect(size.lines).toBe(1);
        expect(size.fits).toBe(true);
        expect(size.height).toBeGreaterThanOrEqual(44);
      }
      const bounds = await overview.boundingBox();
      const menu = await nav.boundingBox();
      if (!bounds || !menu) throw Error("Navegação ausente");
      if (width === 1440) {
        expect(bounds.width).toBeGreaterThanOrEqual(880);
        expect(menu.x + menu.width).toBeLessThan(bounds.x);
      } else expect(menu.y + menu.height).toBeLessThan(bounds.y);

      if (width === 360) await checkMobileButtons(page, nav);

      const project = overview.getByLabel("Projeto do resumo");
      const period = overview.getByLabel("Período de abertura");
      await project.selectOption(local.project);
      await period.selectOption("30");
      await overview
        .getByRole("button", { name: "Atualizar visão geral" })
        .click();
      const open = overview.getByRole("button", { name: "Abrir incidente" });
      await open.press("Enter");
      const list = page.getByRole("button", { name: /Lista de incidentes/ });
      await expectFocus(list);
      await page.getByText(incident, { exact: true }).waitFor();
      await checkWidth(page, "Detalhe do incidente");
      if (width === 360) {
        await page
          .getByRole("button", { name: "Próximas evidências" })
          .press("Enter");
        await page.getByText(/Página 2 · Runtime/).waitFor();
        await list.focus();
      }
      await page.keyboard.press("Enter");
      await expectFocus(open);
      expect(await project.inputValue()).toBe(local.project);
      expect(await period.inputValue()).toBe("30");
      await checkWidth(page, "Retorno à visão geral");

      await area("Meus projetos").click();
      const projects = page.getByRole("region", { name: "Lista de projetos" });
      await projects.getByLabel("Buscar projetos").fill(local.project);
      const card = projects
        .getByRole("button")
        .filter({ hasText: local.project });
      await card.waitFor();
      await checkWidth(page, "Meus projetos");
      await card.press("Enter");
      const back = page.getByRole("button", { name: "← Voltar", exact: true });
      await back.waitFor();
      await checkWidth(page, "Detalhe do projeto");
      const shortcuts = page.getByRole("tablist", {
        name: "Seções do projeto",
      });
      for (const [name, target] of [
        ["Proteção", "Redirecionamento de página"],
        ["Proteção", "Redirecionamento de CTA"],
        ["Proteção", "Origens autorizadas"],
        ["Conversões", "Páginas originais"],
        ["Resumo", "Resumo do período"],
        ["Incidentes", "Incidentes"],
        ["Incidentes", "Histórico de alertas"],
        ["Instalação", "Instalações"],
      ]) {
        const tab = shortcuts.getByRole("tab", { name, exact: true });
        await tab.press("Enter");
        await expectFocus(tab);
        const visible = page.getByRole("tabpanel");
        expect(await visible.count()).toBe(1);
        await visible
          .getByRole("heading", { name: target, exact: true })
          .waitFor();
        await checkWidth(page, name);
      }
      await back.press("Enter");
      await expectFocus(card);
      await checkWidth(page, "Retorno aos projetos");

      await area("Incidentes").click();
      await page
        .getByRole("region", { name: "Central de incidentes" })
        .waitFor();
      await checkWidth(page, "Incidentes");
      await area("Configurações").click();
      await page.getByRole("region", { name: "Notificações locais" }).waitFor();
      await page.getByText("Diagnóstico da cópia", { exact: true }).waitFor();
      await checkWidth(page, "Configurações");
      await area("Dashboard").click();
      await overview.locator(".metrics").waitFor();
      await checkWidth(page, "Retorno ao Dashboard");
      await page.close();
    }
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
