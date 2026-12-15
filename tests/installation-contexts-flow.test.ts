import { chromium, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • contextos retidos da instalação por teclado em 360 px", async () => {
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
    const url = `${admin.url}/projects/${local.project}/installations/${local.id}/contexts`;
    expect((await page.request.get(url)).status()).toBe(401);

    async function enter(target: Locator) {
      await target.waitFor();
      await expect.poll(() => target.isEnabled()).toBe(true);
      await target.press("Enter");
    }
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await enter(page.getByRole("button", { name: "Entrar" }));
    await enter(
      page
        .getByRole("navigation", { name: "Principal" })
        .getByRole("button", { name: "Meus projetos" }),
    );
    expect((await page.request.get(url + "?source=runtime")).status()).toBe(
      400,
    );
    for (const id of [local.project, local.id]) {
      expect(
        (await page.request.get(url.replace(id, crypto.randomUUID()))).status(),
      ).toBe(404);
    }
    const projects = page.getByRole("region", { name: "Lista de projetos" });
    await projects.getByLabel("Buscar projetos").fill(local.project);
    await enter(
      projects.getByRole("button").filter({ hasText: local.project }),
    );
    await page
      .getByRole("tab", { name: "Instalação", exact: true })
      .press("Enter");
    const panel = page
      .getByRole("region", { name: "Instalações do projeto" })
      .getByRole("article")
      .filter({ hasText: local.id })
      .getByRole("region", { name: "Contextos retidos" });
    async function consult(name: string) {
      const [response] = await Promise.all([
        page.waitForResponse(url),
        enter(panel.getByRole("button", { name, exact: true })),
      ]);
      expect(response.request().method()).toBe("GET");
      expect(response.status()).toBe(200);
      expect(response.headers()["cache-control"]).toContain("no-store");
      return response.json();
    }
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
    expect(await consult("Consultar contextos")).toEqual([]);
    const empty = panel.getByText("Nenhum contexto retido.", { exact: true });
    await empty.waitFor();
    await checkWidth("Sem registros");

    // Registros sintéticos locais, sem abrir páginas monitoradas nem coletar dados.
    const legacyAt = "2025-03-01T00:00:00.123Z";
    const runtimeAt = "2025-03-01T00:01:00.456Z";
    const origin = "https://origem-sintetica.test";
    await db.query(
      `INSERT INTO observations(installation_id, source, event_id, payload, received_at) VALUES
       ($1,'legacy',gen_random_uuid(),'{"context":"file"}',$2),
       ($1,'runtime',gen_random_uuid(),$3::jsonb,$4::timestamptz - interval '1 second'),
       ($1,'runtime',gen_random_uuid(),$3::jsonb,$4)`,
      [
        local.id,
        legacyAt,
        JSON.stringify({ context: "https", origin }),
        runtimeAt,
      ],
    );
    expect(await consult("Atualizar contextos")).toEqual([
      {
        source: "legacy",
        context: "file",
        originState: "absent",
        count: 1,
        lastReceivedAt: legacyAt,
      },
      {
        source: "runtime",
        context: "https",
        originState: "present",
        count: 2,
        lastReceivedAt: runtimeAt,
      },
    ]);
    for (const at of [legacyAt, runtimeAt]) {
      const stamp = panel.locator(`time[datetime="${at}"]`);
      await stamp.waitFor();
      expect(await stamp.innerText()).toContain("UTC");
    }
    expect(await empty.count()).toBe(0);
    const cards = panel.getByRole("article");
    expect(await cards.count()).toBe(2);
    expect(await cards.first().locator("dd").allTextContents()).toMatchObject([
      "Omitida",
      "1",
      expect.stringContaining("UTC"),
    ]);
    expect(await cards.last().locator("dd").allTextContents()).toMatchObject([
      "Informada",
      "2",
      expect.stringContaining("UTC"),
    ]);
    const text = await panel.innerText();
    expect(text).toMatch(/legacy/i);
    expect(text).toMatch(/runtime/i);
    expect(text).not.toContain("origem-sintetica.test");
    await checkWidth("Contextos agrupados");
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
