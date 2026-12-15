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
  expect(overflow, stage).toBeLessThanOrEqual(0);
}

async function tabTo(page: Page, target: Locator, reverse = false) {
  await page.keyboard.press(reverse ? "Shift+Tab" : "Tab");
  const visible = await target.evaluate((element) => {
    const style = getComputedStyle(element);
    return (
      element.matches(":focus-visible") &&
      style.outlineStyle !== "none" &&
      parseFloat(style.outlineWidth) > 0 &&
      style.outlineColor !== "rgba(0, 0, 0, 0)"
    );
  });
  expect(visible, `Foco em ${target} a ${page.viewportSize()?.width} px`).toBe(
    true,
  );
}

test("T4 • login e visão geral por teclado sem rolagem horizontal", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const longName = "ProjetoT4".padEnd(80, "X");
    await db.query("UPDATE projects SET name = $1 WHERE id = $2", [
      longName,
      local.project,
    ]);
    const hosts = ["primeiro.test", "segundo.test"];
    for (const host of hosts) {
      await db.query(
        "INSERT INTO incidents(id, project_id, hostname) VALUES ($1, $2, $3)",
        [crypto.randomUUID(), local.project, host],
      );
    }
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
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      await page.goto(admin.url);
      await expect.poll(() => button("Entrar").isEnabled()).toBe(true);
      await checkWidth(page, `Login a ${width} px`);
      await tabTo(page, page.getByLabel("Chave local"));
      await page.keyboard.insertText(admin.key);
      await tabTo(page, button("Entrar"));
      await page.keyboard.press("Enter");

      const overview = page.getByRole("region", { name: "Visão geral" });
      await overview.locator(".metrics").waitFor();
      await checkWidth(page, `Visão geral a ${width} px`);
      // Reinicia a sequência de Tab após a remoção do formulário de login.
      await page.reload();
      await overview.locator(".metrics").waitFor();
      await tabTo(page, button("Sair"));
      await tabTo(page, button("Dashboard"));
      await tabTo(page, button("Meus projetos"));
      await tabTo(page, button("Incidentes"));
      await tabTo(page, button("Configurações"));
      await tabTo(page, button("+ Novo projeto"));
      await tabTo(page, overview.getByLabel("Projeto do resumo"));
      const period = overview.getByLabel("Período de abertura");
      await tabTo(page, period);
      const domain = overview.getByLabel("Domínio do incidente");
      await tabTo(page, domain);
      await tabTo(page, button("Atualizar visão geral"));
      await tabTo(page, domain, true);
      await tabTo(page, period, true);
      await checkWidth(page, `Filtros em foco a ${width} px`);
      const status = overview.getByRole("status");
      const live = await status.elementHandle();
      await overview
        .getByLabel("Projeto do resumo")
        .selectOption(local.project);
      await expect
        .poll(() => status.innerText())
        .toContain("para consultar os filtros");
      await button("Atualizar visão geral").click();
      await expect
        .poll(() => status.innerText())
        .toBe("Visão geral atualizada.");
      expect(await live.evaluate((node) => node.isConnected)).toBe(true);
      const descriptions = new Set<string>();
      for (const host of hosts) {
        const card = overview.getByRole("article").filter({ hasText: host });
        const open = card.getByRole("button", {
          name: "Abrir projeto",
          exact: true,
        });
        const id = await open.getAttribute("aria-describedby");
        if (!id) throw Error("Descrição ausente");
        const description = page.locator(`[id="${id}"]`);
        expect(await description.count()).toBe(1);
        expect(await description.innerText()).toBe(`${longName} · ${host}`);
        descriptions.add(id);
      }
      expect(descriptions.size).toBe(hosts.length);
      await checkWidth(page, `Nome longo a ${width} px`);
      await page.close();
    }
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
