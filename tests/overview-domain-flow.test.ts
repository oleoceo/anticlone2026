import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • domínio exato, projeto e período na visão geral em 360 px", async () => {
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

    const domain = "exemplo.test";
    const active = crypto.randomUUID();
    const closed = crypto.randomUUID();
    const subdomain = crypto.randomUUID();
    await db.query(
      `INSERT INTO incidents(id, project_id, hostname, opened_at, closed_at) VALUES
       ($4, $1, $3, now() - interval '10 days', NULL),
       ($5, $1, $3, now() - interval '20 days', now() - interval '19 days'),
       ($6, $1, 'loja.exemplo.test', now() - interval '1 day', NULL),
       (gen_random_uuid(), $2, $3, now() - interval '2 days', NULL)`,
      [local.project, other, domain, active, closed, subdomain],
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
    });
    page.setDefaultTimeout(5000);
    const overview = page.getByRole("region", { name: "Visão geral" });
    const metrics = overview.locator(".metrics");
    const filter = overview.getByLabel("Domínio do incidente");
    const period = overview.getByLabel("Período de abertura");
    const count = (label: string) =>
      metrics
        .locator("div")
        .filter({ hasText: label })
        .locator("strong")
        .innerText();

    async function refresh(
      params: Record<string, string>,
      activeNow: number,
      openings: string[],
    ) {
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
      expect(await count("Incidentes ativos agora")).toBe(String(activeNow));
      expect(await count("Abertos no período")).toBe(String(openings.length));
      const cards = overview.getByRole("article");
      expect(await cards.count()).toBe(openings.length);
      for (const id of openings)
        expect(await cards.getByText(id, { exact: true }).count()).toBe(1);
      const overflow = await page.evaluate(
        () =>
          Math.max(
            document.documentElement.scrollWidth,
            document.body.scrollWidth,
          ) - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    }

    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar" }).click();
    await metrics.waitFor();
    await overview.getByLabel("Projeto do resumo").selectOption(local.project);
    await period.selectOption("30");
    await filter.fill(domain);
    await refresh({ days: "30", domain }, 1, [active, closed]);

    // O incidente ativo foi aberto antes da janela de sete dias.
    await period.selectOption("7");
    await refresh({ days: "7", domain }, 1, []);
    await overview.getByText("Nenhum incidente aberto no período.").waitFor();

    for (const suffix of [
      "domain=exemplo.test&domain=outro.test",
      "domain=*.test",
      "domain=%C2%A0",
    ]) {
      expect(
        (
          await page.request.get(admin.url + "/overview?days=7&" + suffix)
        ).status(),
      ).toBe(400);
    }
    await period.selectOption("custom");
    const dateAgo = (n: number) =>
      new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
    const from = dateAgo(12),
      to = dateAgo(8);
    await overview.getByLabel("Início UTC").fill(from);
    await overview.getByLabel("Fim UTC").fill(to);
    await refresh({ from, to, domain }, 1, [active]);
    await period.selectOption("7");
    await overview.getByRole("button", { name: "Limpar domínio" }).click();
    expect(await filter.inputValue()).toBe("");
    await refresh({ days: "7" }, 2, [subdomain]);
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
