import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • atividade do projeto por janela, criação e arquivo em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const empty = crypto.randomUUID();
    const older = crypto.randomUUID();
    await db.query("INSERT INTO projects(id, original_origin) VALUES ($1,$2)", [
      empty,
      local.urls[1],
    ]);
    await db.query("INSERT INTO installations(id, project_id) VALUES ($1,$2)", [
      older,
      local.project,
    ]);
    const receipts = await db.query<{ source: string; received_at: Date }>(
      `INSERT INTO observations(installation_id,source,event_id,payload,received_at) VALUES
       ($1,'runtime',gen_random_uuid(),'{}',now()-interval '2 hours'),
       ($2,'legacy',gen_random_uuid(),'{}',now()-interval '48 hours')
       RETURNING source, received_at`,
      [local.id, older],
    );
    const received = Object.fromEntries(
      receipts.rows.map((row) => [row.source, row.received_at.toISOString()]),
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
    const path = (id: string) =>
      admin.url + "/projects/" + id + "/installations/activity";
    const endpoint = path(local.project);
    expect((await page.request.get(endpoint + "?hours=24")).status()).toBe(401);
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Meus projetos" })
      .click();
    for (const query of [
      "",
      "?hours=2",
      "?hours=24&hours=1",
      "?hours=24&extra=1",
    ]) {
      expect((await page.request.get(endpoint + query)).status()).toBe(400);
    }
    expect(
      (
        await page.request.get(path(crypto.randomUUID()) + "?hours=24")
      ).status(),
    ).toBe(404);

    const projects = page.getByRole("region", { name: "Lista de projetos" });
    const activity = page.getByRole("region", { name: "Atividade do projeto" });
    const windowSelect = activity.getByLabel("Janela do resumo do projeto");
    const consult = activity.getByRole("button", {
      name: "Consultar atividade do projeto",
    });
    async function openProject(id: string) {
      await projects.getByLabel("Buscar projetos").fill(id);
      await projects.getByRole("button").filter({ hasText: id }).click();
      await page
        .getByRole("tab", { name: "Instalação", exact: true })
        .press("Enter");
      await activity.waitFor();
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
    async function query(id: string, hours: 1 | 24 | 168) {
      await windowSelect.selectOption(String(hours));
      const [response] = await Promise.all([
        page.waitForResponse(path(id) + "?hours=" + hours),
        consult.press("Enter"),
      ]);
      expect(response.status()).toBe(200);
      const data = await response.json();
      expect(data.hours).toBe(hours);
      expect(new Date(data.checkedAt).toISOString()).toBe(data.checkedAt);
      return data;
    }
    await openProject(empty);
    expect(await query(empty, 24)).toMatchObject({
      total: 0,
      recent: 0,
      inactive: 0,
      unknown: 0,
      runtimeRecent: 0,
      legacyRecent: 0,
      runtimeAt: null,
      legacyAt: null,
    });
    await activity
      .getByText("Nenhuma instalação vinculada.", { exact: true })
      .waitFor();
    await checkWidth();
    await page.getByRole("button", { name: "← Voltar", exact: true }).click();
    await openProject(local.project);

    async function checkSummary(hours: 1 | 24 | 168, unknown: number) {
      const runtimeRecent = hours >= 24 ? 1 : 0;
      const legacyRecent = hours === 168 ? 1 : 0;
      const recent = runtimeRecent + legacyRecent;
      const inactive = 2 - recent;
      expect(await query(local.project, hours)).toMatchObject({
        total: 2 + unknown,
        recent,
        inactive,
        unknown,
        runtimeRecent,
        legacyRecent,
        runtimeAt: received.runtime,
        legacyAt: received.legacy,
      });
      for (const text of [
        `Comunicação recente · ${recent}`,
        `Inativas na janela · ${inactive}`,
        `Sem dados retidos · ${unknown}`,
      ])
        await activity.getByText(text, { exact: true }).waitFor();
      await checkWidth();
    }
    await checkSummary(24, 0);
    await windowSelect.selectOption("1");
    await activity
      .getByText("Comunicação recente · 1", { exact: true })
      .waitFor({ state: "hidden" });
    await checkSummary(1, 0);
    await checkSummary(168, 0);
    await page.getByRole("button", { name: "Nova instalação" }).click();
    await page
      .getByLabel("Nome da instalação")
      .fill("Instalação sem registros T4");
    await page.getByRole("button", { name: "Criar instalação" }).click();
    await page
      .getByText("Instalação sem registros T4", { exact: true })
      .waitFor();
    await activity
      .getByText("Sem dados retidos · 0", { exact: true })
      .waitFor({ state: "hidden" });
    await checkSummary(24, 1);

    await page.getByRole("tab", { name: "Resumo", exact: true }).press("Enter");
    const archive = page.getByRole("region", { name: "Arquivo do projeto" });
    await archive.getByRole("button", { name: "Arquivar projeto" }).click();
    await archive
      .getByRole("button", { name: "Confirmar arquivamento" })
      .click();
    await archive.getByRole("button", { name: "Restaurar projeto" }).waitFor();
    await page
      .getByRole("tab", { name: "Instalação", exact: true })
      .press("Enter");
    expect(
      await page.getByRole("button", { name: "Nova instalação" }).count(),
    ).toBe(0);
    await checkSummary(24, 1);
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
