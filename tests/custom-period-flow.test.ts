import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • período personalizado inclusivo em UTC e retorno aos sete dias em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const other = crypto.randomUUID();
    await db.query(
      "INSERT INTO projects(id, original_origin, name) VALUES ($1, $2, 'Outro projeto T4')",
      [other, local.urls[1]],
    );

    // O intervalo personalizado fica inteiramente fora dos últimos sete dias.
    const now = Date.now();
    const dateAgo = (days: number) =>
      new Date(now - days * 86400000).toISOString().slice(0, 10);
    const from = dateAgo(15);
    const to = dateAgo(14);
    await db.query(
      `INSERT INTO incidents(project_id, hostname, opened_at) VALUES
       ($1, 'antes.test', $3::timestamptz - interval '1 microsecond'),
       ($1, 'inicio.test', $3::timestamptz),
       ($1, 'fim.test', $4::timestamptz - interval '1 microsecond'),
       ($1, 'depois.test', $4::timestamptz),
       ($1, 'recente.test', now() - interval '1 hour'),
       ($2, 'outro.test', $3::timestamptz)`,
      [local.project, other, from + "T00:00:00Z", dateAgo(13) + "T00:00:00Z"],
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
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
      timezoneId: "America/Sao_Paulo",
    });
    page.setDefaultTimeout(5000);
    const overview = page.getByRole("region", { name: "Visão geral" });
    const period = overview.getByLabel("Período de abertura");
    const start = overview.getByLabel("Início UTC");
    const end = overview.getByLabel("Fim UTC");
    const metrics = overview.locator(".metrics");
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
    async function refresh(params: Record<string, string>, hosts: string[]) {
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
      const query = new URL(response.url()).searchParams;
      expect([...query].sort()).toEqual(
        Object.entries({ ...params, project: local.project }).sort(),
      );
      await metrics.waitFor();
      const opened = metrics
        .locator("div")
        .filter({ hasText: "Abertos no período" });
      expect(await opened.locator("strong").innerText()).toBe(
        String(hosts.length),
      );
      const cards = overview.getByRole("article");
      expect(await cards.count()).toBe(hosts.length);
      for (const host of hosts)
        expect(await cards.filter({ hasText: host }).count()).toBe(1);
    }

    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar" }).click();
    await metrics.waitFor();
    await period.selectOption("custom");
    await start.fill(from);
    await end.fill(to);
    await overview.getByLabel("Projeto do resumo").selectOption(local.project);
    for (const width of [860, 1440, 360]) {
      await page.setViewportSize({ width, height: 740 });
      await checkWidth("Filtros personalizados " + width);
    }
    await refresh({ from, to }, ["inicio.test", "fim.test"]);
    await checkWidth("Resultados do período personalizado");

    await period.selectOption("7");
    expect(await start.isVisible()).toBe(false);
    expect(await end.isVisible()).toBe(false);
    await refresh({ days: "7" }, ["recente.test"]);
    await checkWidth("Últimos sete dias");
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
