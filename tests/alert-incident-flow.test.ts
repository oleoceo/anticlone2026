import { chromium, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • alertas do projeto em 360 px devolvem foco ao acionador no retorno e no 404", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    // Abrir a ocorrência anterior do mesmo domínio distingue o acionador do primeiro cartão.
    const previous = crypto.randomUUID();
    const current = crypto.randomUUID();
    const domain = crypto.randomUUID() + ".test";
    await db.query(
      `WITH occurrences AS (
         INSERT INTO incidents(id, project_id, hostname, opened_at, closed_at)
         VALUES ($1,$3,$4,'2025-03-01T10:00:00Z','2025-03-01T11:00:00Z'),
                ($2,$3,$4,'2025-03-02T10:00:00Z',NULL)
         RETURNING id, opened_at
       )
       INSERT INTO outbox(incident_id, installation_id, type, created_at)
       SELECT id, $5, 'initial', opened_at FROM occurrences`,
      [previous, current, local.project, domain, local.id],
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
    async function focused(control: Locator) {
      await expect
        .poll(() => control.evaluate((el) => document.activeElement === el))
        .toBe(true);
    }
    async function checkWidth() {
      expect(
        await page.evaluate(
          () =>
            Math.max(
              document.body.scrollWidth,
              document.documentElement.scrollWidth,
            ) - document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0);
    }

    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page
      .getByRole("region", { name: "Visão geral" })
      .locator(".metrics")
      .waitFor();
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
    const history = page.getByRole("region", { name: "Histórico de alertas" });
    await history.getByRole("button", { name: "Ver alertas" }).click();
    const cards = history.getByRole("article");
    await expect.poll(() => cards.count()).toBe(2);
    const open = cards
      .filter({ hasText: previous })
      .getByRole("button", { name: /Abrir incidente/ });
    const back = history.getByRole("button", { name: /Voltar aos alertas/ });
    const url =
      admin.url + "/projects/" + local.project + "/incidents/" + previous;
    await expect.poll(() => open.isEnabled()).toBe(true);
    await open.focus();
    await focused(open);
    await checkWidth();
    async function enter() {
      const [response] = await Promise.all([
        page.waitForResponse(url),
        page.keyboard.press("Enter"),
      ]);
      expect(response.request().method()).toBe("GET");
      return response.status();
    }
    expect(await enter()).toBe(200);
    await focused(back);
    await history
      .getByRole("heading", { name: domain + " · Encerrado" })
      .waitFor();
    await history.getByText(previous, { exact: true }).waitFor();
    await checkWidth();
    await page.keyboard.press("Enter");
    await focused(open);
    expect(await cards.count()).toBe(2);

    await page.route(url, (route) => route.fulfill({ status: 404 }));
    await focused(open);
    expect(await open.isEnabled()).toBe(true);
    expect(await enter()).toBe(404);
    await page
      .getByText("Incidente indisponível. Atualize o histórico.", {
        exact: true,
      })
      .waitFor();
    await focused(open);
    expect(await back.count()).toBe(0);
    expect(await cards.count()).toBe(2);
    await checkWidth();
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
