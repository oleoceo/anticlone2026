import { closeResources } from "./close-resources.js";
import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • foco no resultado do Dashboard após sucesso, falha e nova tentativa em 520 × 296", async () => {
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
      viewport: { width: 520, height: 296 },
    });
    page.setDefaultTimeout(5000);
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar" }).click();

    const dashboard = page.locator(".dashboard");
    const metrics = dashboard.locator(".metrics");
    const status = dashboard.locator(':scope > [role="status"]');
    const refresh = dashboard.getByRole("button", {
      name: "Atualizar visão geral",
      exact: true,
    });
    const overview = (url: URL) =>
      url.origin === admin.url && url.pathname === "/overview";

    async function submit(code: 200 | 503) {
      expect(
        await refresh.evaluate((el) => el === document.activeElement),
      ).toBe(true);
      const [response] = await Promise.all([
        page.waitForResponse(
          (res) =>
            overview(new URL(res.url())) && res.request().method() === "GET",
        ),
        page.keyboard.press("Enter"),
      ]);
      expect(response.status()).toBe(code);
      const message =
        code === 200
          ? "Visão geral atualizada."
          : "Não foi possível carregar a visão geral. Tente atualizar novamente.";
      await expect.poll(() => status.innerText()).toBe(message);
      // Medir sem rolar o elemento pelo Playwright, inclusive as bordas do foco.
      await expect
        .poll(() =>
          status.evaluate((el) => {
            const style = getComputedStyle(el);
            const rect = el.getBoundingClientRect();
            const width = parseFloat(style.outlineWidth);
            const margin = Math.max(0, width + parseFloat(style.outlineOffset));
            return {
              focused:
                document.activeElement === el && el.matches(":focus-visible"),
              outlined:
                width > 0 &&
                style.outlineStyle !== "none" &&
                style.outlineColor !== "rgba(0, 0, 0, 0)",
              visible:
                rect.height > 0 &&
                rect.top >= margin &&
                rect.bottom + margin <= window.innerHeight,
            };
          }),
        )
        .toEqual({ focused: true, outlined: true, visible: true });
      expect(await metrics.isVisible()).toBe(code === 200);
    }

    // Separar a consulta automática do login das três submissões pelo teclado.
    await metrics.waitFor();
    await dashboard.getByLabel("Domínio do incidente").focus();
    await page.keyboard.press("Tab");
    await submit(200);
    await page.route(overview, (route) => route.fulfill({ status: 503 }), {
      times: 1,
    });
    await page.keyboard.press("Shift+Tab");
    await submit(503);
    await page.keyboard.press("Shift+Tab");
    await submit(200);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
