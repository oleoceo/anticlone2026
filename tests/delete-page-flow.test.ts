import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";

test("T4 • excluir página arquivada preserva a irmã ativa e retorna ao Dashboard em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    // Projeto sintético independente da instalação que serve o laboratório.
    const project = crypto.randomUUID();
    const target = crypto.randomUUID();
    const sibling = crypto.randomUUID();
    let revision = crypto.randomUUID();
    const siblingRevision = crypto.randomUUID();
    await db.query(
      `INSERT INTO projects(id,name,original_origin,archived)
       VALUES ($1,'Catálogo T4','http://127.0.0.1:5010',false)`,
      [project],
    );
    await db.query(
      `INSERT INTO pages(id,project_id,path,name,archived,revision)
       VALUES ($1,$3,'/oferta','Oferta anterior',true,$4),
              ($2,$3,'/inicio','Início',false,$5)`,
      [target, sibling, project, revision, siblingRevision],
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
    const endpoint =
      admin.url + "/projects/" + project + "/pages/" + target + "/delete";
    const options = {
      headers: { Origin: new URL(admin.url).origin },
      data: { revision, confirmId: target },
    };
    expect((await page.request.post(endpoint, options)).status()).toBe(401);
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    const nav = page.getByRole("navigation", { name: "Principal" });
    await nav.getByRole("button", { name: "Meus projetos" }).click();
    const projects = page.getByRole("region", { name: "Lista de projetos" });
    await projects.getByLabel("Buscar projetos").fill(project);
    await projects.getByRole("button").filter({ hasText: project }).click();
    await page
      .getByRole("tab", { name: "Conversões", exact: true })
      .press("Enter");
    const catalog = page.getByRole("region", { name: "Páginas originais" });
    await catalog.getByRole("button", { name: "Ver páginas" }).click();
    const cards = catalog.getByRole("article");
    const archived = cards.filter({ hasText: target });
    const active = cards.filter({ hasText: sibling });
    const remove = { name: "Excluir página definitivamente", exact: true };
    const start = archived.getByRole("button", remove);
    const cancel = archived.getByRole("button", {
      name: "Cancelar",
      exact: true,
    });
    const field = archived.getByLabel("Confirmar UUID da página");
    const confirm = archived.getByRole("button", {
      name: "Confirmar exclusão definitiva",
      exact: true,
    });
    await active.waitFor();
    expect(await active.getByRole("button", remove).count()).toBe(0);

    expect((await page.request.post(endpoint, options)).status()).toBe(403);
    const { csrf } = await (
      await page.request.get(admin.url + "/report")
    ).json();
    const valid = {
      ...options,
      headers: { ...options.headers, "X-CSRF-Token": csrf },
    };
    expect((await page.request.post(endpoint + "?x=1", valid)).status()).toBe(
      400,
    );
    expect(
      (
        await page.request.post(endpoint, {
          ...valid,
          data: { revision, confirmId: sibling },
        })
      ).status(),
    ).toBe(400);
    const absent = crypto.randomUUID();
    expect(
      (
        await page.request.post(endpoint.replace(target, absent), {
          ...valid,
          data: { revision, confirmId: absent },
        })
      ).status(),
    ).toBe(404);
    const posts: string[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST") posts.push(req.url());
    });
    await page.route("**/projects/**/delete", (route) =>
      route.request().url() === endpoint ? route.continue() : route.abort(),
    );
    async function prepare() {
      await start.press("Enter");
      await expect
        .poll(() => cancel.evaluate((el) => el === document.activeElement))
        .toBe(true);
      expect(await field.inputValue()).toBe("");
    }
    await prepare();
    await field.fill(sibling);
    expect(await confirm.isDisabled()).toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await field.fill(target);
    await cancel.press("Enter");
    await start.waitFor();
    await expect
      .poll(() => start.evaluate((el) => el === document.activeElement))
      .toBe(true);
    expect(await field.count()).toBe(0);
    expect(posts).toEqual([]);

    await prepare();
    await field.fill(target);
    await expect.poll(() => confirm.isEnabled()).toBe(true);
    expect(posts).toEqual([]);
    revision = crypto.randomUUID();
    await db.query("UPDATE pages SET revision=$2 WHERE id=$1", [
      target,
      revision,
    ]);
    const [stale] = await Promise.all([
      page.waitForResponse(endpoint),
      confirm.press("Enter"),
    ]);
    expect(stale.status()).toBe(409);
    await page.getByText(/Exclusão não confirmada/).waitFor();
    await start.waitFor();
    expect(await field.count()).toBe(0);
    expect(posts.splice(0)).toEqual([endpoint]);
    await prepare();
    await field.fill(target);
    const [response] = await Promise.all([
      page.waitForResponse((res) => res.request().method() === "POST"),
      confirm.press("Enter"),
    ]);
    expect(response.url()).toBe(endpoint);
    expect(response.request().postDataJSON()).toEqual({
      revision,
      confirmId: target,
    });
    expect(response.status()).toBe(204);
    await page
      .getByRole("region", { name: "Visão geral" })
      .locator(".metrics")
      .waitFor();
    expect(
      await nav
        .getByRole("button", { name: "Dashboard" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(await catalog.count()).toBe(0);
    const notice = page.getByText("Página excluída definitivamente.", {
      exact: true,
    });
    await expect
      .poll(() => notice.evaluate((el) => document.activeElement === el))
      .toBe(true);
    expect(posts).toEqual([endpoint]);

    const remaining = await db.query(
      `SELECT id, project_id, path, name, archived, revision FROM pages
       WHERE project_id=$1 OR id IN ($2,$3)`,
      [project, target, sibling],
    );
    expect(remaining.rows).toEqual([
      {
        id: sibling,
        project_id: project,
        path: "/inicio",
        name: "Início",
        archived: false,
        revision: siblingRevision,
      },
    ]);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
