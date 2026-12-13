import { chromium, type Page } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";

test("T4 • exclusão invalida a confirmação em outra aba da mesma sessão", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const name = "Homônimos T4 " + crypto.randomUUID();
    const a = crypto.randomUUID();
    const b = crypto.randomUUID();
    const revision = crypto.randomUUID();
    await db.query(
      `INSERT INTO projects(id, original_origin, name, archived, revision)
       VALUES ($1,$3,$4,true,$5), ($2,$3,$4,true,gen_random_uuid())`,
      [a, b, local.urls[0], name, revision],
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
    const context = await browser.newContext({
      viewport: { width: 360, height: 740 },
    });
    context.setDefaultTimeout(5000);
    const first = await context.newPage();
    const second = await context.newPage();
    const endpoint = admin.url + "/projects/" + a + "/delete";
    const posts: string[] = [];
    context.on("request", (req) => {
      if (req.method() === "POST") posts.push(req.url());
    });
    // Restringe a escrita à primeira aba e à fixture criada nesta execução.
    await context.route("**/projects/*/delete", (route) => {
      const req = route.request();
      return req.frame().page() === first && req.url() === endpoint
        ? route.continue()
        : route.abort();
    });
    function controls(page: Page) {
      const storage = page.getByRole("region", { name: "Armazenamento" });
      const cards = storage.getByRole("article").filter({
        has: page.getByRole("heading", { name, exact: true }),
      });
      const target = cards.filter({ hasText: a });
      const other = cards.filter({ hasText: b });
      const field = storage.getByLabel("Confirmar UUID do projeto");
      const confirm = storage.getByRole("button", {
        name: "Confirmar exclusão definitiva",
      });
      async function settings() {
        await page
          .getByRole("navigation", { name: "Principal" })
          .getByRole("button", { name: "Configurações" })
          .click();
        await target.waitFor();
        await other.waitFor();
      }
      async function prepare() {
        await page.bringToFront();
        await target
          .getByRole("button", { name: "Excluir projeto definitivamente" })
          .press("Enter");
        const cancel = target.getByRole("button", { name: "Cancelar" });
        await expect
          .poll(() => cancel.evaluate((el) => el === document.activeElement))
          .toBe(true);
        await field.fill(a);
        await expect.poll(() => confirm.isEnabled()).toBe(true);
      }
      async function checkRemoval() {
        await expect.poll(() => target.count()).toBe(0);
        await other
          .getByRole("button", { name: "Excluir projeto definitivamente" })
          .waitFor();
        expect(await cards.count()).toBe(1);
        expect(await field.count()).toBe(0);
        expect(await confirm.count()).toBe(0);
        expect(await storage.innerText()).not.toContain(a);
        expect(await page.getByLabel("Chave local").count()).toBe(0);
      }
      return { settings, prepare, checkRemoval, confirm, field };
    }
    const author = controls(first);
    const observer = controls(second);
    await first.goto(admin.url);
    await first.getByLabel("Chave local").fill(admin.key);
    await first.getByRole("button", { name: "Entrar" }).click();
    await author.settings();
    await second.goto(admin.url);
    await observer.settings();
    await observer.prepare();
    await author.prepare();
    expect(await observer.field.inputValue()).toBe(a);
    expect(await observer.confirm.isEnabled()).toBe(true);
    const login = admin.url + "/session";
    expect(posts).toEqual([login]);
    const [response] = await Promise.all([
      first.waitForResponse(endpoint),
      author.confirm.press("Enter"),
    ]);
    expect(response.status()).toBe(204);
    expect(response.request().postDataJSON()).toEqual({
      revision,
      confirmId: a,
    });
    await author.checkRemoval();
    // Apenas retomar a aba, sem recarregar nem reaplicar a consulta.
    await second.bringToFront();
    await observer.checkRemoval();
    await expect
      .poll(() => second.evaluate(() => document.activeElement?.id))
      .toBe("storage-heading");
    expect((await context.request.get(admin.url + "/report")).status()).toBe(
      200,
    );
    expect(posts).toEqual([login, endpoint]);

    // Reter a segunda escrita até o aviso da primeira chegar à aba ocupada.
    const c = crypto.randomUUID();
    const d = crypto.randomUUID();
    await db.query(
      `INSERT INTO projects(id,original_origin,name,archived)
       VALUES ($1,$3,'Concorrente C',true),($2,$3,'Concorrente D',true)`,
      [c, d, local.urls[0]],
    );
    const url = (id: string) => admin.url + "/projects/" + id + "/delete";
    const region = (page: Page) =>
      page.getByRole("region", { name: "Armazenamento" });
    const item = (page: Page, id: string) =>
      region(page).getByRole("article").filter({ hasText: id });
    async function arm(page: Page, id: string) {
      await region(page)
        .getByRole("button", { name: "Recarregar", exact: true })
        .click();
      const card = item(page, id);
      await card
        .getByRole("button", { name: "Excluir projeto definitivamente" })
        .click();
      await card.getByLabel("Confirmar UUID do projeto").fill(id);
      return card.getByRole("button", {
        name: "Confirmar exclusão definitiva",
      });
    }
    const sendC = await arm(first, c);
    const sendD = await arm(second, d);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await second.route(url(d), async (route) => {
      await gate;
      await route.continue();
    });
    await first.route(url(c), (route) => route.continue());
    await second.evaluate(() => {
      const channel = new BroadcastChannel("anticlone-admin");
      channel.onmessage = (event) => {
        if (event.data === "projects-changed") {
          document.body.dataset.notified = "yes";
          channel.close();
        }
      };
    });
    const doneD = second.waitForResponse(url(d));
    try {
      await Promise.all([second.waitForRequest(url(d)), sendD.click()]);
      const [responseC] = await Promise.all([
        first.waitForResponse(url(c)),
        sendC.click(),
      ]);
      expect(responseC.status()).toBe(204);
      await second.waitForFunction(
        () => document.body.dataset.notified === "yes",
      );
    } finally {
      release();
    }
    expect((await doneD).status()).toBe(204);
    for (const page of [first, second]) {
      await item(page, b).waitFor();
      await expect
        .poll(async () => [
          await item(page, c).count(),
          await item(page, d).count(),
          await item(page, b).count(),
        ])
        .toEqual([0, 0, 1]);
    }
    expect(posts).toEqual([login, endpoint, url(d), url(c)]);
    await first.getByRole("button", { name: "Sair", exact: true }).click();
    await first.getByLabel("Chave local").waitFor();
    await first.evaluate(() => {
      const ch = new BroadcastChannel("anticlone-admin");
      ch.postMessage("projects-changed");
      ch.close();
    });
    await second
      .getByText("Sessão expirada. Entre novamente.", { exact: true })
      .waitFor();
    await expect
      .poll(() =>
        second
          .getByLabel("Chave local")
          .evaluate((el) => el === document.activeElement),
      )
      .toBe(true);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
