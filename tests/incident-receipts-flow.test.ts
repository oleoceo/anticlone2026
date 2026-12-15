import { chromium, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • recebimentos UTC na lista e nos detalhes em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const incident = crypto.randomUUID();
    const empty = crypto.randomUUID();
    const other = crypto.randomUUID();
    const outside = crypto.randomUUID();
    const installation = crypto.randomUUID();
    await db.query(
      "INSERT INTO projects(id, original_origin) VALUES ($1, $2)",
      [other, local.urls[1]],
    );
    await db.query(
      "INSERT INTO installations(id, project_id) VALUES ($1, $2)",
      [installation, other],
    );
    await db.query(
      `INSERT INTO incidents(id, project_id, hostname, opened_at) VALUES
       ($1, $2, '127.0.0.1', '2025-02-28 23:00:00Z'),
       ($3, $2, 'vazio.test', '2025-02-28 23:10:00Z'),
       ($4, $5, '127.0.0.1', '2025-02-28 23:00:00Z')`,
      [incident, local.project, empty, outside, other],
    );

    // O primeiro recebimento fica fora das 50 evidências recentes do detalhe.
    await db.query(
      `WITH inserted AS (
         INSERT INTO observations(installation_id, source, event_id, payload, received_at)
         SELECT $1, CASE WHEN n=0 THEN 'legacy' ELSE 'runtime' END, gen_random_uuid(),
           jsonb_build_object('context','http','origin',$4::text,'observedAt','2025-02-28T23:30:00Z'),
           timestamptz '2025-02-28 20:59:40.123-03' + n * interval '1 second'
         FROM generate_series(0,50) n
         RETURNING installation_id, source, event_id
       )
       INSERT INTO incident_evidence(project_id, incident_id, installation_id, source, event_id)
       SELECT $2, $3, inserted.* FROM inserted`,
      [local.id, local.project, incident, local.urls[1]],
    );
    // Mesmo evento e fonte em outra instalação não podem ampliar o intervalo.
    await db.query(
      `WITH copied AS (
         INSERT INTO observations(installation_id, source, event_id, payload, received_at)
         SELECT $1, source, event_id, payload, timestamptz '2025-03-02 12:00:00Z'
         FROM observations WHERE installation_id=$2 AND source='legacy'
         RETURNING installation_id, source, event_id
       )
       INSERT INTO incident_evidence(project_id, incident_id, installation_id, source, event_id)
       SELECT $3, $4, copied.* FROM copied`,
      [installation, local.id, other, outside],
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
      .getByRole("button", { name: "Meus projetos" })
      .click();
    await page.getByLabel("Buscar projetos").fill(local.project);
    await page
      .getByRole("region", { name: "Lista de projetos" })
      .locator(".project")
      .click();
    await page
      .getByRole("tab", { name: "Incidentes", exact: true })
      .press("Enter");

    const region = page.getByRole("region", { name: "Incidentes do projeto" });
    const card = region.getByRole("button", { name: /127\.0\.0\.1/ });
    const noEvidence = region.getByRole("button", { name: /vazio\.test/ });
    const back = region.getByRole("button", { name: /Lista de incidentes/ });
    async function checkReceipts(target: Locator, retained: boolean) {
      const text = (await target.innerText()).replace(/\s+/g, " ");
      expect(text).not.toContain("2025-03-02 12:00:00");
      if (retained) {
        expect(text).toMatch(
          /Primeiro recebimento[\s·:]*2025-02-28 23:59:40\.123 UTC/,
        );
        expect(text).toMatch(
          /Último recebimento[\s·:]*2025-03-01 00:00:30\.123 UTC/,
        );
        expect(text).not.toContain("Sem evidências retidas");
      } else {
        expect(text).toContain("Sem evidências retidas");
        expect(text).not.toMatch(
          /Primeiro recebimento|Último recebimento|23:59:40\.123|00:00:30\.123/,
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
    }

    await region.getByRole("button", { name: "Ver incidentes" }).click();
    await checkReceipts(card, true);
    await checkReceipts(noEvidence, false);
    const path = "/projects/" + local.project + "/incidents/";
    expect((await page.request.get(admin.url + path + outside)).status()).toBe(
      404,
    );

    await card.click();
    await region.getByText(incident, { exact: true }).waitFor();
    await checkReceipts(region, true);
    await region
      .getByRole("button", { name: "Próximas evidências" })
      .press("Enter");
    await region.getByText(/Página 2 · Runtime/).waitFor();
    await checkReceipts(region, true);
    await back.click();
    await noEvidence.click();
    await region.getByText(empty, { exact: true }).waitFor();
    await checkReceipts(region, false);
    expect(
      await region
        .getByRole("navigation", { name: "Páginas de evidências" })
        .count(),
    ).toBe(0);
    await back.click();
    await checkReceipts(card, true);
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
