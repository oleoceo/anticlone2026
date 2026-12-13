import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • linha do tempo da central e retorno por teclado em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const domain = crypto.randomUUID() + ".test";
    const attempted = crypto.randomUUID();
    const delivered = crypto.randomUUID();
    const first = "2025-02-28T23:59:59.123Z";
    const opened = "2025-03-01T00:00:00.000Z";
    const tried = "2025-03-01T00:00:01.000Z";
    const last = "2025-03-01T00:00:02.456Z";
    const closed = "2025-03-01T00:00:03.000Z";
    const reopened = "2025-03-02T12:00:00.000Z";
    const sent = "2025-03-02T12:00:01.000Z";
    await db.query(
      `INSERT INTO incidents(id, project_id, hostname, opened_at, closed_at)
       VALUES ($1,$2,$3,$4,$5), ($6,$2,$3,$7,NULL)`,
      [attempted, local.project, domain, opened, closed, delivered, reopened],
    );
    await db.query(
      `WITH events AS (
         INSERT INTO observations(installation_id, source, event_id, payload, received_at)
         VALUES ($1,'legacy',$2,'{}',$3), ($1,'runtime',$4,'{}',$5),
                ($1,'runtime',$6,'{}',$7)
         RETURNING installation_id, source, event_id
       )
       INSERT INTO incident_evidence(project_id, incident_id, installation_id, source, event_id)
       SELECT $8, CASE WHEN event_id=$6 THEN $9::uuid ELSE $10::uuid END, events.* FROM events`,
      [
        local.id,
        crypto.randomUUID(),
        first,
        crypto.randomUUID(),
        last,
        crypto.randomUUID(),
        reopened,
        local.project,
        delivered,
        attempted,
      ],
    );
    // Uma entrega de outro tipo não confirma a tentativa do alerta inicial.
    await db.query(
      `INSERT INTO outbox(incident_id, installation_id, type, created_at, attempted_at, sent_at)
       VALUES ($1,$2,'initial',$3,$4,NULL), ($1,$2,'extra',$3,$4,$5),
              ($6,$2,'initial',$7,$8,$8)`,
      [attempted, local.id, opened, tried, last, delivered, reopened, sent],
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
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Incidentes", exact: true })
      .click();
    const center = page.getByRole("region", { name: "Central de incidentes" });
    const host = center.getByLabel("Domínio do incidente");
    await host.fill(domain);
    await center.getByRole("button", { name: "Aplicar filtros" }).click();
    const cards = center.getByRole("article");
    await expect.poll(() => cards.count()).toBe(2);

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

    async function inspect(
      id: string,
      expected: { kind: string; at: string }[],
    ) {
      const open = cards
        .filter({ hasText: id })
        .getByRole("button", { name: "Abrir incidente" });
      const url = admin.url + "/projects/" + local.project + "/incidents/" + id;
      const [response] = await Promise.all([
        page.waitForResponse(url),
        open.press("Enter"),
      ]);
      expect(response.status()).toBe(200);
      expect((await response.json()).timeline).toEqual(expected);
      const timeline = center.getByRole("region", { name: "Linha do tempo" });
      await timeline.waitFor();
      const labels: Record<string, string> = {
        opened: "Incidente aberto",
        firstReceived: "Primeiro recebimento",
        lastReceived: "Último recebimento",
        queued: "Alerta na fila local",
        attempted: "Tentativa de envio local",
        sent: "Entrega local confirmada",
        closed: "Incidente encerrado",
      };
      if (id === attempted)
        expect(await timeline.getByText(labels.sent).count()).toBe(0);
      const items = timeline.locator("li");
      expect(await items.count()).toBe(expected.length);
      for (const [index, event] of expected.entries()) {
        expect(
          await items
            .nth(index)
            .getByText(labels[event.kind], { exact: true })
            .count(),
        ).toBe(1);
        const stamp = items.nth(index).locator("time[datetime]");
        expect(await stamp.count()).toBe(1);
        expect(await stamp.getAttribute("datetime")).toBe(event.at);
      }
      await checkWidth();
      const back = center.getByRole("button", { name: /Lista de incidentes/ });
      await expect
        .poll(() => back.evaluate((el) => document.activeElement === el))
        .toBe(true);
      await page.keyboard.press("Enter");
      await expect
        .poll(() => open.evaluate((el) => document.activeElement === el))
        .toBe(true);
      expect(await host.inputValue()).toBe(domain);
      await checkWidth();
    }

    await inspect(attempted, [
      { kind: "closed", at: closed },
      { kind: "lastReceived", at: last },
      { kind: "attempted", at: tried },
      { kind: "queued", at: opened },
      { kind: "opened", at: opened },
      { kind: "firstReceived", at: first },
    ]);
    // Recebimento único e empates em dois instantes distintos.
    await inspect(delivered, [
      { kind: "sent", at: sent },
      { kind: "attempted", at: sent },
      { kind: "queued", at: reopened },
      { kind: "firstReceived", at: reopened },
      { kind: "opened", at: reopened },
    ]);
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
