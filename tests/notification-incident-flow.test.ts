import type { NotificationPage } from "../apps/admin/notification-history.js";
import { chromium, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • retorno ao alerta da segunda página filtrada por teclado em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    // Dois cartões na página 2 distinguem o acionador do primeiro botão da lista.
    await db.query(
      `WITH entries AS (
         INSERT INTO incidents(project_id, hostname)
         SELECT $1, 'alerta-' || n || '.test' FROM generate_series(1,52) n
         RETURNING id
       )
       INSERT INTO outbox(incident_id, type) SELECT id, 'initial' FROM entries`,
      [local.project],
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
    const endpoint = admin.url + "/notifications";
    expect((await page.request.get(endpoint)).status()).toBe(401);
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page
      .getByRole("region", { name: "Visão geral" })
      .locator(".metrics")
      .waitFor();
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Configurações" })
      .click();
    const history = page.getByRole("region", {
      name: "Histórico global de notificações",
    });
    const project = history.getByLabel("Projeto das notificações");
    const status = history.getByLabel("Situação da entrega");
    const cards = history.getByRole("article");
    async function query(button: string, params: Record<string, string>) {
      const [response] = await Promise.all([
        page.waitForResponse((res) => {
          const url = new URL(res.url());
          return (
            url.origin === admin.url &&
            url.pathname === "/notifications" &&
            res.request().method() === "GET"
          );
        }),
        history.getByRole("button", { name: button, exact: true }).click(),
      ]);
      expect(response.status()).toBe(200);
      expect([...new URL(response.url()).searchParams].sort()).toEqual(
        Object.entries(params).sort(),
      );
      return (await response.json()) as NotificationPage;
    }
    async function checkWidth() {
      const overflow = await page.evaluate(
        () =>
          Math.max(
            document.documentElement.scrollWidth,
            document.body.scrollWidth,
          ) - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    }
    await query("Ver histórico global", {});
    await project.waitFor();
    await project.selectOption(local.project);
    await status.selectOption("queued");
    const filters = { project: local.project, status: "queued" };
    const first = await query("Aplicar filtros", filters);
    expect(first.items).toHaveLength(50);
    if (!first.nextCursor) throw Error("Falta cursor da segunda página");
    const second = await query("Próxima página", {
      ...filters,
      cursor: first.nextCursor,
    });
    expect(second.items).toHaveLength(2);
    const target = second.items[1];
    expect(target.projectId).toBe(local.project);
    const open = cards
      .filter({ hasText: target.incidentId })
      .getByRole("button", { name: /Abrir incidente/ });
    async function checkPageTwo() {
      await history.getByText(/Página 2 ·/).waitFor();
      expect(await project.inputValue()).toBe(local.project);
      expect(await status.inputValue()).toBe("queued");
      expect(await cards.getByRole("heading").allTextContents()).toEqual(
        second.items.map((item) => item.hostname),
      );
      await checkWidth();
    }
    async function checkFocus(locator: Locator) {
      await expect
        .poll(() => locator.evaluate((el) => el === document.activeElement))
        .toBe(true);
    }
    await checkPageTwo();
    await expect.poll(() => open.isEnabled()).toBe(true);
    await open.focus();
    await checkFocus(open);
    const detailUrl =
      admin.url +
      "/projects/" +
      local.project +
      "/incidents/" +
      target.incidentId;
    const [response] = await Promise.all([
      page.waitForResponse(detailUrl),
      page.keyboard.press("Enter"),
    ]);
    expect(response.request().method()).toBe("GET");
    expect(response.status()).toBe(200);
    const back = page.getByRole("button", { name: /Voltar aos alertas/ });
    await checkFocus(back);
    await page.getByText(target.incidentId, { exact: true }).waitFor();
    await page
      .getByRole("heading")
      .filter({ hasText: target.hostname })
      .waitFor();
    await checkWidth();
    await page.keyboard.press("Enter");
    await checkFocus(open);
    await checkPageTwo();
    expect(
      await history
        .getByRole("button", { name: "Próxima página" })
        .isDisabled(),
    ).toBe(true);
    // O histórico de cursores também deve sobreviver ao detalhe.
    const previous = await query("Página anterior", filters);
    expect(previous.items.map((item) => item.id)).toEqual(
      first.items.map((item) => item.id),
    );
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
