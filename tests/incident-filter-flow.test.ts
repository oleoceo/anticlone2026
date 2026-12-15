import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • filtros e limpeza dos incidentes do projeto em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const domain = "exemplo.test";
    const before = crypto.randomUUID();
    const closed = crypto.randomUUID();
    const active = crypto.randomUUID();
    const subdomain = crypto.randomUUID();
    await db.query(
      `INSERT INTO incidents(id, project_id, hostname, opened_at, closed_at) VALUES
       ($3, $1, $2, '2024-02-27 23:59:59Z', '2024-02-28 00:00:00Z'),
       ($4, $1, $2, '2024-02-28 00:00:00Z', '2024-02-28 15:00:00Z'),
       ($5, $1, $2, '2024-02-29 23:59:59.999999Z', NULL),
       ($6, $1, 'loja.exemplo.test', '2024-02-29 12:00:00Z', NULL)`,
      [local.project, domain, before, closed, active, subdomain],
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
    const status = region.getByLabel("Status do incidente");
    const host = region.getByLabel("Domínio do incidente");
    const start = region.getByLabel("Início UTC");
    const end = region.getByLabel("Fim UTC");
    const path = `/projects/${local.project}/incidents`;
    const cards = region.getByRole("button", { name: /exemplo\.test/ });

    async function consult(
      button: string,
      params: Record<string, string>,
      ids: string[],
    ) {
      const [response] = await Promise.all([
        page.waitForResponse((res) => {
          const url = new URL(res.url());
          return (
            url.origin === admin.url &&
            url.pathname === path &&
            res.request().method() === "GET"
          );
        }),
        region.getByRole("button", { name: button, exact: true }).click(),
      ]);
      expect(response.status()).toBe(200);
      expect([...new URL(response.url()).searchParams].sort()).toEqual(
        Object.entries(params).sort(),
      );
      const rows: { id: string }[] = await response.json();
      expect(rows.map((row) => row.id).sort()).toEqual([...ids].sort());
      await expect.poll(() => cards.count()).toBe(ids.length);
      const overflow = await page.evaluate(
        () =>
          Math.max(
            document.documentElement.scrollWidth,
            document.body.scrollWidth,
          ) - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    }

    const range = { domain, from: "2024-02-28", to: "2024-02-29" };
    await status.selectOption("active");
    await host.fill(domain);
    await start.fill(range.from);
    await end.fill(range.to);
    await consult("Ver incidentes", { ...range, status: "active" }, [active]);
    await region
      .getByRole("button", { name: /^exemplo\.test · Confirmado/ })
      .waitFor();

    await region
      .getByRole("button", { name: /^exemplo\.test · Confirmado/ })
      .click();
    const back = region.getByRole("button", { name: /Lista de incidentes/ });
    await expect
      .poll(() => back.evaluate((el) => document.activeElement === el))
      .toBe(true);
    await page.keyboard.press("Enter");
    await expect
      .poll(() => cards.first().evaluate((el) => document.activeElement === el))
      .toBe(true);
    expect(await status.inputValue()).toBe("active");
    expect(await host.inputValue()).toBe(domain);
    expect(await cards.count()).toBe(1);
    await status.selectOption("closed");
    await consult("Atualizar incidentes", { ...range, status: "closed" }, [
      closed,
    ]);
    await region
      .getByRole("button", { name: /^exemplo\.test · Encerrado/ })
      .waitFor();

    await region.getByRole("button", { name: "Limpar filtros" }).click();
    expect(await status.inputValue()).toBe("all");
    for (const field of [host, start, end])
      expect(await field.inputValue()).toBe("");
    for (const query of [
      "status=all",
      "domain=*.test",
      "domain=x.test&domain=y.test",
      "from=2024-02-28",
      "to=2024-02-29",
      "from=2024-02-29&to=2024-02-28",
      "extra=1",
    ]) {
      expect(
        (await page.request.get(admin.url + path + "?" + query)).status(),
      ).toBe(400);
    }
    await consult("Atualizar incidentes", {}, [
      before,
      closed,
      active,
      subdomain,
    ]);
    await region
      .getByRole("button", { name: /^loja\.exemplo\.test/ })
      .waitFor();
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
