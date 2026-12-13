import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • central de incidentes, isolamento e retorno aos filtros em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const other = crypto.randomUUID();
    const domain = crypto.randomUUID() + ".test";
    const first = crypto.randomUUID();
    const second = crypto.randomUUID();
    await db.query(
      "INSERT INTO projects(id, original_origin, name) VALUES ($1, $2, 'Segundo projeto T4')",
      [other, local.urls[1]],
    );
    // O domínio sozinho deve encontrar os dois projetos e excluir o subdomínio.
    await db.query(
      `INSERT INTO incidents(id, project_id, hostname) VALUES
       ($1, $2, $3), ($4, $5, $3), (gen_random_uuid(), $2, $6)`,
      [first, local.project, domain, second, other, "loja." + domain],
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
    expect((await page.request.get(admin.url + "/incidents")).status()).toBe(
      401,
    );
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Incidentes", exact: true })
      .click();

    const center = page.getByRole("region", { name: "Central de incidentes" });
    const host = center.getByLabel("Domínio do incidente");
    const project = center.getByLabel("Projeto dos incidentes");
    const cards = center.getByRole("article");
    const open = cards.getByRole("button", { name: "Abrir incidente" });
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
    async function apply(expected: number) {
      const [response] = await Promise.all([
        page.waitForResponse((res) => {
          const url = new URL(res.url());
          return (
            url.origin === admin.url &&
            url.pathname === "/incidents" &&
            res.request().method() === "GET" &&
            url.searchParams.get("domain") === domain
          );
        }),
        center.getByRole("button", { name: "Aplicar filtros" }).click(),
      ]);
      expect(response.status()).toBe(200);
      await expect.poll(() => cards.count()).toBe(expected);
      await expect.poll(() => open.count()).toBe(expected);
      expect(await cards.filter({ hasText: domain }).count()).toBe(expected);
      expect(await cards.filter({ hasText: "loja." + domain }).count()).toBe(0);
      await checkWidth("Lista filtrada");
    }

    await host.fill(domain);
    await apply(2);
    for (const [projectId, incidentId, foreignId] of [
      [local.project, first, second],
      [other, second, first],
    ]) {
      await project.selectOption(projectId);
      await apply(1);
      await open.click();
      const back = page.getByRole("button", { name: /Lista de incidentes/ });
      await back.waitFor();
      await expect
        .poll(() => back.evaluate((n) => n === document.activeElement))
        .toBe(true);
      await page.getByText(incidentId, { exact: true }).waitFor();
      await checkWidth("Detalhe do incidente");
      const crossed = await page.request.get(
        admin.url + "/projects/" + projectId + "/incidents/" + foreignId,
      );
      expect(crossed.status()).toBe(404);

      await back.click();
      await open.waitFor();
      await expect
        .poll(() => open.evaluate((n) => n === document.activeElement))
        .toBe(true);
      expect(await project.inputValue()).toBe(projectId);
      expect(await host.inputValue()).toBe(domain);
      expect(await cards.count()).toBe(1);
      await checkWidth("Retorno aos filtros");
    }
    await center.getByRole("button", { name: "Limpar filtros" }).click();
    expect(await project.inputValue()).toBe("");
    expect(await host.inputValue()).toBe("");
    for (const q of [
      "cursor=bad",
      "cursor=x&cursor=y",
      "project=bad",
      "from=2026-02-29&to=2026-03-01",
      "unknown=true",
    ]) {
      expect(
        (await page.request.get(admin.url + "/incidents?" + q)).status(),
      ).toBe(400);
    }
    await db.query(
      `INSERT INTO incidents(id,project_id,hostname,opened_at,closed_at)
      SELECT gen_random_uuid(),$1,$2,now()-interval '1 day'-n*interval '1 microsecond',now() FROM generate_series(1,52)n`,
      [other, domain],
    );
    await host.fill(domain);
    await apply(50);
    const ids = () =>
      cards.locator(":scope > code:first-of-type").allTextContents();
    const firstPage = await ids();
    expect(firstPage.length).toBe(50);
    await center.getByRole("button", { name: "Próxima página" }).click();
    await expect.poll(() => cards.count()).toBe(4);
    await expect
      .poll(() =>
        center
          .getByRole("status")
          .evaluate((n) => n === document.activeElement),
      )
      .toBe(true);
    expect(new Set([...firstPage, ...(await ids())]).size).toBe(54);
    await center.getByRole("button", { name: "Página anterior" }).click();
    await expect.poll(() => cards.count()).toBe(50);
    expect(
      await cards.first().getByText(firstPage[0], { exact: true }).count(),
    ).toBe(1);
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
