import { chromium } from "@playwright/test";
import { expect, test } from "vitest";
import { Pool } from "pg";
import { lab } from "../apps/lab/index.js";
import { startAdmin } from "../apps/admin/server.js";

test("T2 T4 • versões independentes nas páginas controladas", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const local = await lab(db);
  const browser = await chromium.launch();
  const admin = await startAdmin(
    db,
    async () => ({ sources: [], incidents: [] }),
    0,
    Date.now,
    local.testNotification,
    local.id,
    local.kit,
  );
  try {
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
    });
    page.setDefaultTimeout(5000);
    const base =
      admin.url +
      "/projects/" +
      local.project +
      "/installations/" +
      local.id +
      "/distribution";
    expect((await page.request.get(base + "/history")).status()).toBe(401);
    expect((await page.request.get(base)).status()).toBe(401);
    expect((await page.request.get(base + "/report")).status()).toBe(401);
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
      .getByRole("tab", { name: "Instalação", exact: true })
      .press("Enter");
    const click = (name: string) =>
      page.getByRole("button", { name, exact: true }).click();
    await click("Ver versões");
    await click("Ver histórico de versões");
    await page.getByText("Nenhuma mudança registrada.").waitFor();
    const choices = await (await page.request.get(base)).json();
    expect(
      (
        await page.request.post(base, {
          headers: { Origin: admin.url },
          data: choices,
        })
      ).status(),
    ).toBe(403);
    const csrf = (await (await page.request.get(admin.url + "/report")).json())
      .csrf;
    const headers = { Origin: admin.url, "X-CSRF-Token": csrf };
    expect(
      (
        await page.request.post(base, {
          headers,
          data: { ...choices, legacy: "/other.js" },
        })
      ).status(),
    ).toBe(400);
    const boot = page.getByLabel("Versão do Bootstrap"),
      legacy = page.getByLabel("Versão do Legacy");
    await boot.selectOption("1.1.0");
    await legacy.selectOption("1.0.0");
    await click("Salvar versões");
    await page.getByText(/Versões salvas/).waitFor();
    // A shared destination can contain versions with different ingestion paths.
    await click("Gerar kit");
    await page.getByLabel("Bloco principal", { exact: true }).waitFor();
    await page.getByLabel("Bloco independente", { exact: true }).waitFor();
    expect(
      (await page.request.post(base, { headers, data: choices })).status(),
    ).toBe(409);
    const tab = await browser.newPage();
    const urls: string[] = [];
    tab.on("request", (req) => {
      if (req.resourceType() === "script") urls.push(req.url());
    });
    for (const origin of local.urls) {
      await tab.goto(origin + "/vendas", { timeout: 5000 });
      expect(urls.splice(0).sort()).toEqual([
        origin + "/assets/bootstrap/v1.1.0.js",
        origin + "/assets/legacy/v1.0.0.js",
      ]);
      await expect
        .poll(
          async () =>
            (
              await db.query(
                "SELECT source,payload->>'artifactVersion' AS version,payload->>'pagePath' AS path FROM observations WHERE installation_id=$1 AND payload->>'origin'=$2 ORDER BY source",
                [local.id, origin],
              )
            ).rows,
          { timeout: 5000 },
        )
        .toEqual([
          { source: "legacy", version: "1.0.0", path: null },
          { source: "runtime", version: "1.1.0", path: "/vendas" },
        ]);
    }
    const compare = () => click("Comparar versões recebidas");
    await legacy.selectOption("alias");
    await compare();
    await page.getByText("Legacy · Coincide", { exact: true }).waitFor();
    expect(await legacy.inputValue()).toBe("alias");
    const lock = await db.connect();
    try {
      await lock.query("BEGIN");
      await lock.query("LOCK TABLE installations IN ACCESS EXCLUSIVE MODE");
      const fallback = await page.request.get(local.urls[1], { timeout: 3000 });
      expect(await fallback.text()).toContain("/assets/legacy/v1.0.0.js");
    } finally {
      await lock.query("ROLLBACK");
      lock.release();
    }
    await click("Recarregar versões");
    await boot.selectOption("alias");
    await legacy.selectOption("alias");
    await click("Salvar versões");
    await page.getByText(/Versões salvas/).waitFor();
    await compare();
    await page
      .getByText("Legacy · Versão diferente", { exact: true })
      .waitFor();
    await tab.reload({ timeout: 5000 });
    await expect
      .poll(
        async () =>
          (await (await page.request.get(base + "/report")).json()).legacy
            .state,
        { timeout: 5000 },
      )
      .toBe("match");
    await compare();
    await page.getByText("Legacy · Coincide", { exact: true }).waitFor();
    await click("Ver histórico de versões");
    const history = page.getByRole("region", { name: "Histórico de versões" });
    await history
      .getByText("Legacy · 1.0.0 → alias", { exact: true })
      .waitFor();
    expect(await history.locator("article").count()).toBe(2);
    expect(await history.locator("article").first().innerText()).toContain(
      "Bootstrap · 1.1.0 → alias",
    );
    expect(await history.locator("article").last().innerText()).toContain(
      "Legacy · alias → 1.0.0",
    );
    expect(urls.sort()).toEqual([
      local.urls[1] + "/bootstrap.js",
      local.urls[1] + "/legacy.js",
    ]);
  } finally {
    await browser.close();
    await admin.app.close();
    await local.close();
    await db.end();
  }
}, 30000);
