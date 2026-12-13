import { chromium, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";

test("T4 • exclusão definitiva entre projetos homônimos em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const name = "A".repeat(44) + crypto.randomUUID();
    async function archivedProject(origin: string) {
      const id = crypto.randomUUID();
      const revision = crypto.randomUUID();
      const incident = crypto.randomUUID();
      const hostname = incident + ".test";
      await db.query(
        `INSERT INTO projects(id, original_origin, name, archived, revision)
         VALUES ($1, $2, $3, true, $4)`,
        [id, origin, name, revision],
      );
      await db.query(
        "INSERT INTO incidents(id, project_id, hostname) VALUES ($1, $2, $3)",
        [incident, id, hostname],
      );
      return { id, revision, origin, incident, hostname };
    }
    const a = await archivedProject(local.urls[0]);
    const b = await archivedProject(local.urls[0]);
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
    const endpoint = admin.url + "/projects/" + a.id + "/delete";
    const options = {
      headers: { Origin: new URL(admin.url).origin },
      data: { revision: a.revision, confirmId: a.id },
    };
    expect((await page.request.post(endpoint, options)).status()).toBe(401);
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Configurações" })
      .click();

    const storage = page.getByRole("region", { name: "Armazenamento" });
    const articles = storage.getByRole("article");
    const homonyms = articles.filter({
      has: page.getByRole("heading", { name, exact: true }),
    });
    const card = (id: string) => homonyms.filter({ hasText: id });
    const button = (id: string, label: string) =>
      card(id).getByRole("button", { name: label, exact: true });
    async function focused(control: Locator) {
      await expect
        .poll(() => control.evaluate((el) => el === document.activeElement))
        .toBe(true);
    }
    await card(a.id).waitFor();
    expect(await homonyms.count()).toBe(2);
    expect((await page.request.post(endpoint, options)).status()).toBe(403);
    const { csrf } = await (
      await page.request.get(admin.url + "/report")
    ).json();
    const headers = { ...options.headers, "X-CSRF-Token": csrf };
    const valid = { ...options, headers };
    expect(
      (
        await page.request.post(endpoint, {
          ...valid,
          headers: { ...headers, Origin: "https://outside.test" },
        })
      ).status(),
    ).toBe(403);
    expect((await page.request.post(endpoint + "?x=1", valid)).status()).toBe(
      400,
    );
    expect(
      (
        await page.request.post(endpoint, {
          ...valid,
          data: { ...options.data, confirmId: b.id },
        })
      ).status(),
    ).toBe(400);
    const missing = crypto.randomUUID();
    expect(
      (
        await page.request.post(
          admin.url + "/projects/" + missing + "/delete",
          { ...valid, data: { ...options.data, confirmId: missing } },
        )
      ).status(),
    ).toBe(404);
    const posts: string[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST") posts.push(req.url());
    });
    // Só o UUID sintético desta execução pode chegar à rota de exclusão.
    await page.route("**/projects/*/delete", (route) =>
      route.request().url() === endpoint ? route.continue() : route.abort(),
    );

    const start = button(a.id, "Excluir projeto definitivamente");
    const cancel = button(a.id, "Cancelar");
    const confirm = button(a.id, "Confirmar exclusão definitiva");
    const field = card(a.id).getByLabel("Confirmar UUID do projeto");
    async function prepare() {
      await start.press("Enter");
      await focused(cancel);
      await field.waitFor();
      expect(await field.inputValue()).toBe("");
      await confirm.waitFor();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(await button(b.id, "Confirmar exclusão definitiva").count()).toBe(
        0,
      );
    }

    await prepare();
    await field.fill(b.id);
    expect(await confirm.isDisabled()).toBe(true);
    await field.fill(a.id + "x");
    expect(await confirm.isDisabled()).toBe(true);
    await field.fill(a.id);
    await storage
      .getByRole("button", { name: "Recarregar", exact: true })
      .press("Enter");
    await focused(
      storage.getByRole("heading", { name: "Armazenamento", exact: true }),
    );
    expect(await field.count()).toBe(0);
    // Cancelar com o UUID preenchido deve descartar a decisão anterior.
    await prepare();
    await field.fill(a.id);
    await cancel.press("Enter");
    await start.waitFor();
    expect(await field.count()).toBe(0);
    await button(b.id, "Excluir projeto definitivamente").press("Enter");
    await focused(button(b.id, "Cancelar"));
    await card(b.id).getByLabel("Confirmar UUID do projeto").fill(a.id);
    expect(
      await button(b.id, "Confirmar exclusão definitiva").isDisabled(),
    ).toBe(true);
    await button(b.id, "Cancelar").press("Enter");
    await focused(button(b.id, "Excluir projeto definitivamente"));
    expect(posts).toEqual([]);

    await prepare();
    await field.fill(a.id);
    await expect.poll(() => confirm.isEnabled()).toBe(true);
    expect(posts).toEqual([]);
    a.revision = crypto.randomUUID();
    await db.query("UPDATE projects SET revision=$2 WHERE id=$1", [
      a.id,
      a.revision,
    ]);
    const [conflict] = await Promise.all([
      page.waitForResponse(endpoint),
      confirm.press("Enter"),
    ]);
    expect(conflict.status()).toBe(409);
    await focused(start);
    expect(await field.count()).toBe(0);
    expect(posts.splice(0)).toEqual([endpoint]);
    await prepare();
    await field.fill(a.id);
    const [response] = await Promise.all([
      page.waitForResponse((res) => res.request().method() === "POST"),
      confirm.press("Enter"),
    ]);
    expect(response.url()).toBe(endpoint);
    expect(response.request().postDataJSON()).toEqual({
      revision: a.revision,
      confirmId: a.id,
    });
    expect(response.status()).toBe(204);
    await expect.poll(() => card(a.id).count()).toBe(0);
    await button(b.id, "Excluir projeto definitivamente").waitFor();
    await focused(
      storage.getByRole("heading", { name: "Armazenamento", exact: true }),
    );
    expect(await homonyms.count()).toBe(1);
    expect(posts).toEqual([endpoint]);

    const projects = await db.query(
      "SELECT id, name, original_origin, archived, revision FROM projects WHERE id IN ($1,$2)",
      [a.id, b.id],
    );
    expect(projects.rows).toEqual([
      {
        id: b.id,
        name,
        original_origin: b.origin,
        archived: true,
        revision: b.revision,
      },
    ]);
    const incidents = await db.query(
      `SELECT id, project_id, hostname FROM incidents
       WHERE project_id IN ($1,$2) OR id IN ($3,$4)`,
      [a.id, b.id, a.incident, b.incident],
    );
    expect(incidents.rows).toEqual([
      { id: b.incident, project_id: b.id, hostname: b.hostname },
    ]);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
