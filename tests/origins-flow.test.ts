import { chromium } from "@playwright/test";
import { expect, test } from "vitest";
import { Pool } from "pg";
import { lab } from "../apps/lab/index.js";
import { startAdmin } from "../apps/admin/server.js";
test("T3 T4 • autorizar e revogar uma origem da cópia controlada", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const local = await lab(db);
  const second = await lab(db);
  const browser = await chromium.launch();
  const admin = await startAdmin(db, async () => ({
    sources: [],
    incidents: [],
  }));
  try {
    const copy = local.urls[1],
      base = admin.url + "/projects/" + local.project + "/origins";
    const page = await browser.newPage({
      viewport: { width: 360, height: 760 },
    });
    page.setDefaultTimeout(5000);
    const headers = { Origin: admin.url };
    expect((await page.request.get(base)).status()).toBe(401);
    expect(
      (
        await page.request.get(
          new URL("/projects/" + local.project + "/origins", local.endpoint)
            .href,
        )
      ).status(),
    ).toBe(404);
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByText("Entrar").click();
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
      .getByRole("tab", { name: "Proteção", exact: true })
      .press("Enter");
    const region = page.getByRole("region", { name: "Origens autorizadas" });
    const click = async (name: string) =>
      region.getByRole("button", { name, exact: true }).click();
    await click("Ver origens");
    await region.getByText("Nenhuma origem adicional.").waitFor();
    expect(
      (
        await page.request.post(base, { headers, data: { origin: copy } })
      ).status(),
    ).toBe(403);
    const field = region.getByLabel("Origem adicional");
    await field.fill(local.urls[0]);
    await click("Autorizar origem");
    await page.getByText(/Informe uma origem local diferente/).waitFor();
    await field.fill(copy);
    await click("Autorizar origem");
    await region.getByText(copy, { exact: true }).waitFor();
    const [added] = await (await page.request.get(base)).json();
    expect(
      (
        await page.request.post(base + "/" + added.id + "/remove", {
          headers,
          data: {},
        })
      ).status(),
    ).toBe(403);
    const visit = async (site: typeof local, count: number, path = "/") => {
      const response = await page.request.get(
        site.urls[1] + path + "?mode=runtime",
      );
      expect(response.status()).toBe(200);
      const tab = await browser.newPage();
      try {
        await tab.goto(site.urls[1] + path + "?mode=runtime", {
          timeout: 5000,
        });
        await expect
          .poll(
            async () =>
              (
                await db.query(
                  "SELECT count(*)::int n FROM observations WHERE installation_id=$1",
                  [site.id],
                )
              ).rows[0].n,
            { timeout: 5000 },
          )
          .toBe(count);
        await site.drain();
      } finally {
        await tab.close();
      }
    };
    const total = async () =>
      (
        await db.query(
          "SELECT count(*)::int n FROM incident_evidence WHERE project_id=$1",
          [local.project],
        )
      ).rows[0].n;
    await visit(local, 1);
    expect(await total()).toBe(0);
    expect(local.messages).toHaveLength(0);
    await visit(second, 1);
    expect(second.messages).toHaveLength(1);
    await click("Revogar origem");
    await click("Manter autorização");
    await click("Revogar origem");
    await click("Confirmar revogação");
    await region.getByText("Nenhuma origem adicional.").waitFor();
    const rules = base.replace("/origins", "/authorized-paths");
    expect(
      (
        await page.request.post(rules, {
          headers,
          data: { origin: copy, path: "/vendas" },
        })
      ).status(),
    ).toBe(403);
    await field.fill(copy);
    const scope = region.getByLabel("Escopo da autorização");
    await scope.selectOption("/vendas");
    await click("Autorizar caminho");
    await region.getByText(copy + "/vendas", { exact: true }).waitFor();
    const combined = base.replace("/origins", "/authorizations");
    expect(await (await page.request.get(combined)).json()).toEqual([
      { origin: copy, path: "/vendas", id: expect.any(String) },
    ]);
    await visit(local, 2, "/vendas");
    expect(await total()).toBe(0);
    await visit(local, 3);
    expect(await total()).toBe(1);
    expect(local.messages).toHaveLength(1);
    await db.query(
      "INSERT INTO observations(installation_id,source,event_id,payload) VALUES($1,'legacy',gen_random_uuid(),$2)",
      [local.id, { context: "http", origin: copy, artifactVersion: "1.0.0" }],
    );
    await local.drain();
    expect(await total()).toBe(2);
    await click("Revogar caminho");
    await click("Confirmar revogação");
    await region.getByText("Nenhuma origem adicional.").waitFor();
    await visit(local, 5, "/vendas");
    expect(await total()).toBe(3);
    await scope.selectOption("");
    await field.fill(copy);
    await click("Autorizar origem");
    await region.getByText(copy, { exact: true }).waitFor();
    await visit(local, 6);
    expect(await total()).toBe(3);
    expect(local.messages).toHaveLength(1);
    await db.query(
      "INSERT INTO authorized_origins(project_id,origin) SELECT $1,'http://127.0.0.1:'||i FROM generate_series(1000,1024) i",
      [local.project],
    );
    await click("Atualizar origens");
    await region.getByText("Página 1 de 2").waitFor();
    expect(await region.locator("article").count()).toBe(25);
    await click("Próximas origens");
    expect(await region.locator("article").count()).toBe(1);
    await click("Origens anteriores");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    await browser.close();
    await admin.app.close();
    await local.close();
    await second.close();
    await db.end();
  }
}, 30000);

test("T3 • worker vê autorização confirmada durante espera pelo projeto", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const local = await lab(db);
  const worker = new Pool({
    connectionString: process.env.DATABASE_URL,
    application_name: local.id,
    options: "-c default_transaction_isolation=repeatable\\ read",
  });
  const client = await db.connect();
  try {
    const { processOne } = await import("../apps/worker/index.js");
    await db.query(
      "INSERT INTO observations(installation_id,source,event_id,payload) VALUES($1,'legacy',gen_random_uuid(),$2)",
      [local.id, { context: "http", origin: local.urls[1] }],
    );
    await client.query("BEGIN");
    await client.query("SELECT id FROM projects WHERE id=$1 FOR UPDATE", [
      local.project,
    ]);
    await client.query(
      "INSERT INTO authorized_origins(project_id,origin) VALUES($1,$2)",
      [local.project, local.urls[1]],
    );
    const task = processOne(worker, local.id, local.urls[1]);
    try {
      await expect
        .poll(
          async () =>
            (
              await db.query(
                "SELECT 1 FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock'",
                [local.id],
              )
            ).rowCount,
          { timeout: 4000 },
        )
        .toBe(1);
    } finally {
      await client.query("COMMIT");
      expect(await task).toBe(true);
    }
    expect(
      (
        await db.query("SELECT id FROM incidents WHERE project_id=$1", [
          local.project,
        ])
      ).rows,
    ).toEqual([]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await worker.end();
    await local.close();
    await db.end();
  }
}, 15000);
