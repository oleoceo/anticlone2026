import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • saúde da fila local sob demanda por teclado em 360 px", async () => {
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
      viewport: { width: 360, height: 740 },
      timezoneId: "America/Sao_Paulo",
    });
    page.setDefaultTimeout(5000);
    const url = admin.url + "/lab/queue-health";
    expect((await page.request.get(url)).status()).toBe(401);

    const reads: string[] = [];
    page.on("request", (req) => {
      if (req.url().startsWith(url)) reads.push(req.method());
    });
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    const login = page.getByRole("button", { name: "Entrar" });
    await expect.poll(() => login.isEnabled()).toBe(true);
    await login.press("Enter");
    await page
      .getByRole("region", { name: "Visão geral" })
      .locator(".metrics")
      .waitFor();
    const settings = page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Configurações" });
    await expect.poll(() => settings.isEnabled()).toBe(true);
    await settings.press("Enter");
    const panel = page.getByRole("region", { name: "Saúde da fila local" });
    await panel.waitFor();
    expect((await page.request.get(url + "?hours=24")).status()).toBe(400);
    expect(reads).toEqual([]);
    expect(await panel.locator("time").count()).toBe(0);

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

    async function consult(name: string) {
      const button = panel.getByRole("button", { name, exact: true });
      await expect.poll(() => button.isEnabled()).toBe(true);
      const [response] = await Promise.all([
        page.waitForResponse(url),
        button.press("Enter"),
      ]);
      expect(response.status()).toBe(200);
      expect(response.headers()["cache-control"]).toContain("no-store");
      const health = await response.json();
      // A fila é global. Outros testes podem ter deixado registros válidos.
      await panel
        .locator(`time[datetime="${health.checkedAt}"]`)
        .first()
        .waitFor();
      for (const [field, label] of Object.entries({
        pendingReconciliation: "Aguardando reconciliação",
        unfinishedAttempts: "Tentativas sem resultado",
        temporaryRejected: "Rejeições temporárias (4xx)",
        permanentRejected: "Rejeições permanentes (5xx)",
        pendingJobsReady: "Tarefas prontas na fila",
        expiredLeases: "Reservas expiradas",
        quarantinedJobs: "Tarefas em quarentena",
      })) {
        const term = panel.getByText(label, { exact: true });
        expect(
          await term.evaluate((el) => el.nextElementSibling?.textContent),
        ).toBe(String(health[field]));
        expect(Number.isSafeInteger(health[field]), field).toBe(true);
        expect(health[field], field).toBeGreaterThanOrEqual(0);
      }
      expect(health.checkedAt).toEqual(expect.any(String));
      for (const field of [
        "checkedAt",
        "oldestQueuedAt",
        "lastAttemptAt",
        "lastAcceptedAt",
        "oldestPendingJobAt",
      ]) {
        const value = health[field];
        if (value === null) continue;
        expect(value, field).toEqual(expect.any(String));
        const iso = new Date(value).toISOString();
        expect(value, field).toBe(iso);
        const stamp = panel.locator(`time[datetime="${iso}"]`).first();
        await stamp.waitFor();
        expect(await stamp.innerText()).toContain("UTC");
      }
      await checkWidth(name);
    }

    await checkWidth("Antes da consulta");
    await consult("Consultar saúde da fila");
    await consult("Atualizar saúde da fila");
    expect(reads).toEqual(["GET", "GET"]);
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
