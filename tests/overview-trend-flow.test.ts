import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • tendência diária de aberturas UTC no Dashboard em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    // Os dois extremos pertencem ao período. O dia bissexto deve aparecer zerado.
    await db.query(
      `INSERT INTO incidents(project_id, hostname, opened_at) VALUES
       ($1, 'antes.test', '2024-02-27 23:59:59.999999Z'),
       ($1, 'inicio.test', '2024-02-28 00:00:00Z'),
       ($1, 'manha.test', '2024-03-01 01:30:00Z'),
       ($1, 'fim.test', '2024-03-01 23:59:59.999999Z'),
       ($1, 'depois.test', '2024-03-02 00:00:00Z')`,
      [local.project],
    );
    const expected = [
      { from: "2024-02-28", to: "2024-02-28", opened: 1 },
      { from: "2024-02-29", to: "2024-02-29", opened: 0 },
      { from: "2024-03-01", to: "2024-03-01", opened: 2 },
    ];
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
      timezoneId: "America/Sao_Paulo",
    });
    page.setDefaultTimeout(5000);
    async function checkWidth(stage: string) {
      const overflow = await page.evaluate(
        () =>
          Math.max(
            document.documentElement.scrollWidth,
            document.body.scrollWidth,
          ) - document.documentElement.clientWidth,
      );
      expect(overflow, stage).toBeLessThanOrEqual(0);
    }
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar" }).click();
    const overview = page.getByRole("region", { name: "Visão geral" });
    await overview.locator(".metrics").waitFor();
    await overview.getByLabel("Projeto do resumo").selectOption(local.project);
    await overview.getByLabel("Período de abertura").selectOption("custom");
    await overview.getByLabel("Início UTC").fill(expected[0].from);
    await overview.getByLabel("Fim UTC").fill(expected[2].to);

    const [response] = await Promise.all([
      page.waitForResponse((res) => {
        const url = new URL(res.url());
        return (
          url.origin === admin.url &&
          url.pathname === "/overview" &&
          res.request().method() === "GET"
        );
      }),
      overview.getByRole("button", { name: "Atualizar visão geral" }).click(),
    ]);
    expect(response.status()).toBe(200);
    const result = await response.json();
    expect(result.trend).toEqual(expected);
    expect(result.opened).toBe(3);
    const opened = overview
      .locator(".metrics div")
      .filter({ hasText: "Abertos no período" });
    expect(await opened.locator("strong").innerText()).toBe("3");

    const trend = page.getByRole("region", { name: "Tendência de aberturas" });
    const summary = trend
      .locator("summary")
      .filter({ hasText: "Ver dados da tendência" });
    await summary.waitFor();
    await checkWidth("Tendência recolhida");
    await summary.press("Enter");
    const table = trend.getByRole("table");
    await table.waitFor();
    const rows = table.locator("tbody tr");
    expect(await rows.count()).toBe(expected.length);
    for (const [index, day] of expected.entries()) {
      const row = rows.nth(index);
      const date = day.from.split("-").reverse().join("/");
      expect(await row.innerText()).toMatch(new RegExp(day.from + "|" + date));
      expect(
        await row
          .getByRole("cell", { name: String(day.opened), exact: true })
          .count(),
      ).toBe(1);
    }
    await checkWidth("Tabela de dados aberta");
    await summary.press("Enter");
    await table.waitFor({ state: "hidden" });
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
