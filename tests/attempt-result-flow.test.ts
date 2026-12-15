import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import type { Alert } from "../apps/admin/alerts.js";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • histórico distingue rejeição, incerteza e entrega em 360 px", async () => {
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

    // Só o histórico é interceptado. Nenhum alerta é enviado ou persistido.
    const outcomes = [
      {
        hostname: "temporaria.test",
        delivery: "Rejeição temporária",
        failure: {
          kind: "rejected",
          stage: "greeting",
          smtpCode: 421,
          permanence: "temporary",
        },
      },
      {
        hostname: "permanente.test",
        delivery: "Rejeição permanente",
        failure: {
          kind: "rejected",
          stage: "recipient",
          smtpCode: 550,
          permanence: "permanent",
        },
      },
      {
        hostname: "incerta.test",
        delivery: "Sem confirmação",
        failure: { kind: "uncertain", reason: "transport" },
      },
      {
        hostname: "entregue.test",
        delivery: "Entregue localmente",
        failure: null,
      },
    ] as const;
    const alerts = outcomes.map(
      (outcome, index) =>
        ({
          ...outcome,
          id: crypto.randomUUID(),
          incidentId: crypto.randomUUID(),
          createdAt: `2025-03-0${5 - index}T23:59:59.000Z`,
          attemptedAt: `2025-03-0${6 - index}T00:00:01.123Z`,
          sentAt: outcome.failure === null ? "2025-03-03T00:00:02.456Z" : null,
        }) satisfies Alert,
    );
    const url = admin.url + "/projects/" + local.project + "/alerts";
    await page.route(url, (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ json: alerts })
        : route.continue(),
    );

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
    const history = page.getByRole("region", { name: "Histórico de alertas" });
    await history.getByRole("button", { name: "Ver alertas" }).click();
    const cards = history.getByRole("article");
    await expect.poll(() => cards.count()).toBe(alerts.length);

    const utc = (iso: string) => iso.replace("T", " ").replace("Z", " UTC");
    for (const alert of alerts) {
      const card = cards.filter({ hasText: alert.hostname });
      const text = await card.innerText();
      expect(await card.locator("strong").innerText()).toContain(
        alert.delivery,
      );
      if (alert.failure)
        expect(text).toContain(
          alert.failure.kind === "uncertain"
            ? "falha de transporte local"
            : alert.failure.smtpCode === 421
              ? "saudação inicial"
              : "destinatário",
        );
      expect(text).toContain(alert.incidentId);
      expect(text).toContain(utc(alert.createdAt));
      expect(text).toContain(utc(alert.attemptedAt));
      if (alert.sentAt) expect(text).toContain(utc(alert.sentAt));
      for (const { delivery } of outcomes)
        expect(text.includes(delivery)).toBe(delivery === alert.delivery);

      // UUIDs e milissegundos podem conter os mesmos dígitos de um código SMTP.
      const result = text
        .replaceAll(alert.incidentId, "")
        .replaceAll(alert.id, "")
        .replace(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3} UTC/g, "");
      const codes = result.match(/\b[2345]\d{2}\b/g) ?? [];
      expect(codes).toEqual(
        alert.failure?.kind === "rejected"
          ? [String(alert.failure.smtpCode)]
          : [],
      );
    }
    const overflow = await page.evaluate(
      () =>
        Math.max(
          document.documentElement.scrollWidth,
          document.body.scrollWidth,
        ) - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
