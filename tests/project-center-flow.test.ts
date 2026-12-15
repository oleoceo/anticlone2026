import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • do projeto ao 51º incidente na Central em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const domain = crypto.randomUUID() + ".test";
    const ids = Array.from({ length: 51 }, () => crypto.randomUUID());
    // Reincidências encerradas, da mais recente à mais antiga.
    await db.query(
      `INSERT INTO incidents(id, project_id, hostname, opened_at, closed_at)
       SELECT id, $1, $2, now() - n * interval '1 hour',
              now() - n * interval '1 hour' + interval '1 minute'
       FROM unnest($3::uuid[]) WITH ORDINALITY AS entries(id, n)`,
      [local.project, domain, ids],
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
      .getByRole("tab", { name: "Incidentes", exact: true })
      .press("Enter");

    const region = page.getByRole("region", { name: "Incidentes do projeto" });
    await region.getByLabel("Domínio do incidente").fill(domain);
    const path = "/projects/" + local.project + "/incidents";
    const [response] = await Promise.all([
      page.waitForResponse((res) => {
        const url = new URL(res.url());
        return (
          url.origin === admin.url &&
          url.pathname === path &&
          url.searchParams.get("domain") === domain
        );
      }),
      region.getByRole("button", { name: "Ver incidentes" }).press("Enter"),
    ]);
    expect(response.status()).toBe(200);
    const rows = region.getByRole("button").filter({ hasText: domain });
    await expect.poll(() => rows.count()).toBe(50);
    const recent = ids.slice(0, 50);
    const labels = await rows.allInnerTexts();
    for (const [index, id] of recent.entries())
      expect(labels[index]).toContain(id);
    expect(await region.innerText()).not.toContain(ids[50]);
    await checkWidth("Lista do projeto");

    const center = page.getByRole("region", { name: "Central de incidentes" });
    const cards = center.getByRole("article");
    async function checkCenter(expected: string[]) {
      await expect.poll(() => cards.count()).toBe(expected.length);
      await expect
        .poll(() => page.evaluate(() => document.activeElement?.id))
        .toBe("center-results");
      expect(
        await center.getByLabel("Projeto dos incidentes").inputValue(),
      ).toBe(local.project);
      expect(await center.getByLabel("Domínio do incidente").inputValue()).toBe(
        domain,
      );
      const texts = await cards.allInnerTexts();
      for (const [index, id] of expected.entries()) {
        expect(texts[index]).toContain(domain);
        expect(texts[index]).toContain(id);
      }
      await checkWidth("Central de incidentes");
    }
    await region
      .getByRole("button", { name: "Abrir na Central" })
      .press("Enter");
    await checkCenter(recent);
    const next = center.getByRole("button", { name: "Próxima página" });
    await next.press("Enter");
    await checkCenter([ids[50]]);
    await center
      .getByRole("button", { name: "Página anterior" })
      .press("Enter");
    await checkCenter(recent);
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
