import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • paginação de 51 evidências pela Central com teclado em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const incident = crypto.randomUUID();
    const domain = incident + ".test";
    const olderInstallation = crypto.randomUUID();
    await db.query(
      "INSERT INTO installations(id, project_id) VALUES ($1, $2)",
      [olderInstallation, local.project],
    );
    await db.query(
      "INSERT INTO incidents(id, project_id, hostname) VALUES ($1, $2, $3)",
      [incident, local.project, domain],
    );
    await db.query(
      `INSERT INTO incidents(project_id,hostname,opened_at,closed_at)
    SELECT $1,$2,now()+interval '1 day',now()+interval '2 days' FROM generate_series(1,50)`,
      [local.project, domain],
    );
    // A evidência mais antiga é a única de outra instalação do mesmo projeto.
    const first = "2025-03-01T00:00:00.000Z";
    await db.query(
      `WITH inserted AS (
        INSERT INTO observations(installation_id, source, event_id, payload, received_at)
        SELECT CASE WHEN n=0 THEN $1::uuid ELSE $2::uuid END,
               CASE WHEN n=0 THEN 'legacy' ELSE 'runtime' END,
               gen_random_uuid(), '{}'::jsonb, $3::timestamptz + n * interval '1 second'
        FROM generate_series(0,50) n
        RETURNING installation_id, source, event_id
      )
      INSERT INTO incident_evidence(project_id, incident_id, installation_id, source, event_id)
      SELECT $4, $5, inserted.* FROM inserted`,
      [olderInstallation, local.id, first, local.project, incident],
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
    await center.getByText(/Página 1 · 50/).waitFor();
    await center.getByRole("button", { name: "Próxima página" }).click();
    await center.getByText(/Página 2 · 1/).waitFor();
    const open = center
      .getByRole("article")
      .filter({ hasText: domain })
      .getByRole("button", { name: "Abrir incidente" });
    const url =
      admin.url + "/projects/" + local.project + "/incidents/" + incident;
    const cards = center.getByRole("article").filter({ hasText: "Recebido" });
    async function checkPage(installation: string, count: number) {
      await expect.poll(() => cards.count()).toBe(count);
      expect(await cards.filter({ hasText: installation }).count()).toBe(count);
      const overflow = await page.evaluate(
        () =>
          Math.max(
            document.documentElement.scrollWidth,
            document.body.scrollWidth,
          ) - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    }
    const [initial] = await Promise.all([
      page.waitForResponse(url),
      open.press("Enter"),
    ]);
    expect(initial.status()).toBe(200);
    const detail = await initial.json();
    expect(detail.nextEvidenceCursor).toEqual(expect.any(String));
    expect(detail.nextEvidenceCursor.length).toBeGreaterThan(0);
    const recent = Array.from({ length: 50 }, (_, i) => ({
      installationId: local.id,
      receivedAt: new Date(Date.parse(first) + (50 - i) * 1000).toISOString(),
    }));
    expect(detail.evidence).toMatchObject(recent);
    await checkPage(local.id, 50);
    expect((await page.request.get(url + "?cursor=bad")).status()).toBe(400);

    const advance = center.getByRole("button", { name: "Próximas evidências" });
    const target =
      url + "?cursor=" + encodeURIComponent(detail.nextEvidenceCursor);
    await page.route(target, (route) => route.fulfill({ status: 400 }), {
      times: 1,
    });
    await advance.press("Enter");
    await page
      .getByText("Página de evidências inválida. Reabra o incidente.")
      .waitFor();
    await checkPage(local.id, 50);
    await expect
      .poll(() => advance.evaluate((el) => el === document.activeElement))
      .toBe(true);
    const [next] = await Promise.all([
      page.waitForResponse((res) => {
        const target = new URL(res.url());
        return (
          target.origin + target.pathname === url &&
          target.searchParams.get("cursor") === detail.nextEvidenceCursor
        );
      }),
      center
        .getByRole("button", { name: "Próximas evidências" })
        .press("Enter"),
    ]);
    expect(next.status()).toBe(200);
    expect(await next.json()).toMatchObject({
      id: incident,
      nextEvidenceCursor: null,
      evidence: [{ installationId: olderInstallation, receivedAt: first }],
    });
    await checkPage(olderInstallation, 1);
    const heading = center.getByRole("heading", {
      name: "Evidências por fonte",
    });
    await expect
      .poll(() => heading.evaluate((el) => el === document.activeElement))
      .toBe(true);
    await center
      .getByRole("button", { name: "Evidências anteriores" })
      .press("Enter");
    await checkPage(local.id, 50);
    await expect
      .poll(() => heading.evaluate((el) => el === document.activeElement))
      .toBe(true);
    await db.query("DELETE FROM observations WHERE installation_id=$1", [
      olderInstallation,
    ]);
    await center
      .getByRole("button", { name: "Próximas evidências" })
      .press("Enter");
    await center
      .getByText("Nenhuma evidência nesta página.", { exact: false })
      .waitFor();
    await checkPage(local.id, 0);
    expect(await advance.isDisabled()).toBe(true);
    expect(await center.getByText(/Nenhuma evidência disponível/).count()).toBe(
      0,
    );
    await expect
      .poll(() => heading.evaluate((el) => el === document.activeElement))
      .toBe(true);
    await center
      .getByRole("button", { name: "Evidências anteriores" })
      .press("Enter");
    await checkPage(local.id, 50);
    await expect
      .poll(() => heading.evaluate((el) => el === document.activeElement))
      .toBe(true);
    await center
      .getByRole("button", { name: /Lista de incidentes/ })
      .press("Enter");
    await expect
      .poll(() => open.evaluate((el) => el === document.activeElement))
      .toBe(true);
    await center.getByText(/Página 2 · 1/).waitFor();
    expect(await host.inputValue()).toBe(domain);
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
