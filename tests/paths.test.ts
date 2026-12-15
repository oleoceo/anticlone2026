import { chromium } from "@playwright/test";
import { expect, test } from "vitest";
import { Pool } from "pg";
import { lab } from "../apps/lab/index.js";
import { listPages } from "../apps/admin/pages.js";
import { incidentDetails } from "../apps/admin/incidents.js";
import { startAdmin } from "../apps/admin/server.js";

test("T1 T3 T4 • rotas sintéticas, aliases e instalações anteriores", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const local = await lab(db);
  const browser = await chromium.launch();
  const admin = await startAdmin(db, async () => ({
    sources: [],
    incidents: [],
  }));
  const copy = local.urls[1];
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    const rows = async () =>
      (
        await db.query(
          "SELECT payload FROM observations WHERE installation_id=$1",
          [local.id],
        )
      ).rows.map((r) => r.payload);
    await page.goto(copy + "/?mode=runtime");
    await expect.poll(rows, { timeout: 5000 }).toHaveLength(1);
    expect((await rows())[0]).toMatchObject({
      pagePath: "/",
      artifactVersion: "1.1.0",
    });
    const fake = {
      ...(await rows())[0],
      eventId: crypto.randomUUID(),
      pagePath: "/vendas",
    };
    const send = async (path: string) =>
      fetch(local.endpoint, {
        method: "POST",
        headers: { Origin: copy, "Content-Type": "application/json" },
        body: JSON.stringify({ ...fake, pagePath: path }),
      });
    expect((await send("/vendas")).status).toBe(403);
    expect((await send("/vendas?secret")).status).toBe(400);
    await page.goto(copy + "/vendas?secret=abc#private");
    await expect.poll(rows, { timeout: 5000 }).toHaveLength(3);
    const events = await rows();
    expect(
      events
        .filter((e) => e.pagePath === "/vendas")
        .map((e) => e.source)
        .sort(),
    ).toEqual(["legacy", "runtime"]);
    expect(JSON.stringify(events)).not.toMatch(/secret|private/);
    await page.route("**/*.js", async (route) => {
      const asset = new URL(route.request().url()).pathname;
      if (asset === "/legacy.js" || asset === "/bootstrap.js") {
        const old = await page.request.get(
          copy + "/assets/" + asset.slice(1, -3) + "/v1.0.0.js",
        );
        expect(old.status()).toBe(200);
        await route.fulfill({ response: old });
      } else await route.continue();
    });
    // Exercise the old installation on a genuinely served document. Fulfilling
    // the HTML through Playwright changes Chromium's loopback address-space checks.
    await page.goto(copy + "/vendas?mode=manual");
    const previousConfig = JSON.stringify([
      local.id,
      new URL("/v1/observations", local.endpoint).href,
      local.urls,
    ]);
    await page.addScriptTag({
      type: "module",
      content: `import {bootstrap} from '/bootstrap.js';
        import {legacy} from '/legacy.js';
        const args=${previousConfig};
        bootstrap(...args);
        legacy(...args);`,
    });
    await expect.poll(rows, { timeout: 5000 }).toHaveLength(5);
    const previous = (await rows()).filter(
      (e) => e.artifactVersion === "1.0.0",
    );
    expect(previous).toHaveLength(2);
    for (const event of previous) expect(event).not.toHaveProperty("pagePath");
    await local.drain();
    expect(local.messages).toHaveLength(1);
    const incident = (
      await db.query("SELECT id FROM incidents WHERE project_id=$1", [
        local.project,
      ])
    ).rows[0].id;
    const details = await incidentDetails(db, local.project, incident);
    expect(details?.evidence.map((e) => e.pagePath).sort()).toEqual([
      "/",
      "/vendas",
      "/vendas",
      null,
      null,
    ]);
    await page.unrouteAll();
    // A page with the previous three-argument installation must still emit the v1 shape.
    const olderInstall = await browser.newPage();
    olderInstall.setDefaultTimeout(5000);
    await olderInstall.goto(copy + "/checkout");
    await olderInstall.evaluate(() =>
      history.replaceState(null, "", "/vendas"),
    );
    const config = JSON.stringify([local.id, local.endpoint, local.urls]);
    await olderInstall.addScriptTag({
      type: "module",
      content: `import {bootstrap} from '/bootstrap.js';
        import {legacy} from '/legacy.js';
        const args=${config};
        bootstrap(...args);
        legacy(...args);`,
    });
    await expect.poll(rows, { timeout: 4000 }).toHaveLength(7);
    await olderInstall.close();
    const compatible = (await rows()).filter(
      (e) => e.artifactVersion === "1.1.0" && !Object.hasOwn(e, "pagePath"),
    );
    expect(compatible.map((e) => e.source).sort()).toEqual([
      "legacy",
      "runtime",
    ]);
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
    const original = local.urls[0];
    await fetch(original + "/vendas", { method: "HEAD" });
    await fetch(original + "/checkout");
    await fetch(original + "/nao-existe");
    await page
      .getByRole("tab", { name: "Conversões", exact: true })
      .press("Enter");
    await page.getByText("Ver páginas").click();
    await page.getByText("Nenhuma página cadastrada.").waitFor();
    await fetch(original + "/vendas?private=abc");
    const catalog = () => listPages(db, local.project);
    await expect.poll(catalog, { timeout: 5000 }).toEqual([
      {
        id: expect.any(String),
        path: "/vendas",
        name: null,
        archived: false,
        revision: expect.any(String),
        served: {
          first: expect.stringMatching(/Z$/),
          last: expect.stringMatching(/Z$/),
        },
      },
    ]);
    await page.getByText("Atualizar páginas").click();
    const pages = page.getByRole("region", { name: "Páginas originais" });
    await pages.getByText("Servida pelo original", { exact: true }).waitFor();
    expect(await pages.locator("time").count()).toBe(2);
    expect(await pages.innerText()).not.toContain("private");
    const [served] = (await catalog())!;
    await page
      .getByRole("tab", { name: "Incidentes", exact: true })
      .press("Enter");
    await page.getByText("Ver incidentes").click();
    await page.getByRole("button", { name: /127.0.0.1 · Confirmado/ }).click();
    await page.getByText("Evidências por fonte").waitFor();
    const summary = page.getByRole("region", { name: "Caminhos do incidente" });
    expect(await summary.locator("article").allTextContents()).toEqual([
      "/Runtime 1 · Legacy 0",
      "/vendasRuntime 1 · Legacy 1",
      "Caminho não informado ou inválidoRuntime 1 · Legacy 1",
    ]);
    for (const [text, count] of [
      ["Sem página correspondente na ocasião", 3],
      ["Caminho servido pelo original", 2],
      ["Página · " + served.id, 2],
      ["Caminho fora do catálogo", 1],
      ["Sem caminho para comparar", 2],
    ] as const) {
      expect(await page.getByText(text, { exact: true }).count()).toBe(count);
    }
    const opened = page.getByRole("region", { name: "Incidentes do projeto" });
    await page
      .getByRole("tab", { name: "Conversões", exact: true })
      .press("Enter");
    const incidentTab = page.getByRole("tab", {
      name: "Incidentes",
      exact: true,
    });
    const archiveUrl =
      admin.url +
      "/projects/" +
      local.project +
      "/pages/" +
      served.id +
      "/archive";
    let resolve!: () => void;
    const pending = new Promise<void>((done) => {
      resolve = done;
    });
    await page.route(
      archiveUrl,
      async (route) => {
        const response = await route.fetch();
        await pending;
        await route.fulfill({ response });
      },
      { times: 1 },
    );
    await pages.getByRole("button", { name: "Arquivar página" }).click();
    await pages
      .getByRole("button", { name: "Confirmar arquivamento da página" })
      .click();
    // A resposta chega entre o foco na aba e o Enter do operador.
    await incidentTab.focus();
    resolve();
    await pages.getByRole("button", { name: "Restaurar página" }).waitFor();
    expect(
      await incidentTab.evaluate((el) => el === document.activeElement),
    ).toBe(true);
    await page.keyboard.press("Enter");
    await opened
      .getByText("Página arquivada", { exact: true })
      .first()
      .waitFor();
    await page
      .getByRole("tab", { name: "Conversões", exact: true })
      .press("Enter");
    await pages.getByRole("button", { name: "Restaurar página" }).click();
    await pages
      .getByRole("button", { name: "Confirmar restauração da página" })
      .click();
    await page
      .getByRole("tab", { name: "Incidentes", exact: true })
      .press("Enter");
    await opened
      .getByText("Página arquivada", { exact: true })
      .first()
      .waitFor({ state: "detached" });
    expect(
      await page
        .getByText("Caminho informado · /vendas", { exact: true })
        .count(),
    ).toBe(2);
    expect(
      await page
        .getByText("Caminho informado · Não informado", { exact: true })
        .count(),
    ).toBe(2);
  } finally {
    await browser.close();
    await admin.app.close();
    await local.close();
    await db.end();
  }
}, 30000);
