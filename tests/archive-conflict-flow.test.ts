import { chromium, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • arquivamento exige nova confirmação após conflito em 360 px", async () => {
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
    });
    page.setDefaultTimeout(5000);
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Meus projetos" })
      .click();
    const projects = page.getByRole("region", { name: "Lista de projetos" });
    await projects.getByLabel("Buscar projetos").fill(local.project);
    const detail = admin.url + "/projects/" + local.project;
    const endpoint = detail + "/archive";
    const [initial] = await Promise.all([
      page.waitForResponse(detail),
      projects.getByRole("button").filter({ hasText: local.project }).click(),
    ]);
    const { revision } = await initial.json();
    const archive = page.getByRole("region", { name: "Arquivo do projeto" });
    const button = (name: string) =>
      archive.getByRole("button", { name, exact: true });
    const start = button("Arquivar projeto");
    const cancel = button("Manter como está");
    const confirm = button("Confirmar arquivamento");

    async function checkFocus(target: Locator) {
      await expect
        .poll(() => target.evaluate((el) => el === document.activeElement))
        .toBe(true);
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
    const writes: unknown[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST" && req.url() === endpoint)
        writes.push(req.postDataJSON());
    });
    await start.press("Enter");
    await checkFocus(cancel);
    await page.keyboard.press("Enter");
    await checkFocus(start);
    expect(writes).toEqual([]);
    await page.getByRole("button", { name: "Editar projeto" }).click();
    const draft = page
      .getByRole("form", { name: "Editar projeto" })
      .getByLabel("Nome do projeto");
    await draft.fill("Rascunho protegido");

    await start.press("Enter");
    await checkFocus(cancel);
    await checkWidth("Confirmação inicial");
    const changed = crypto.randomUUID();
    const name = "Projeto alterado em outra sessão";
    const update = await db.query(
      "UPDATE projects SET name=$2, revision=$3 WHERE id=$1 AND revision=$4 AND NOT archived",
      [local.project, name, changed, revision],
    );
    expect(update.rowCount).toBe(1);

    // A releitura deve ocorrer após o 409, sem repetir o POST automaticamente.
    const responses: number[] = [];
    page.on("response", (res) => {
      if (res.url() === endpoint || res.url() === detail)
        responses.push(res.status());
    });
    const [refreshed] = await Promise.all([
      page.waitForResponse(
        (res) => res.url() === detail && res.request().method() === "GET",
      ),
      confirm.press("Enter"),
    ]);
    expect(responses).toEqual([409, 200]);
    expect(await refreshed.json()).toMatchObject({
      id: local.project,
      name,
      archived: false,
      revision: changed,
    });
    await page.getByRole("heading", { name, exact: true }).waitFor();
    await start.waitFor();
    expect(await confirm.count()).toBe(0);
    expect(writes).toEqual([{ archived: true, revision }]);
    await checkWidth("Projeto recarregado");
    expect(await draft.inputValue()).toBe("Rascunho protegido");
    expect(
      await page.getByRole("button", { name: "Salvar alterações" }).count(),
    ).toBe(0);
    await page
      .getByRole("button", { name: "Descartar rascunho e recarregar" })
      .click();
    await draft.waitFor({ state: "detached" });
    await expect.poll(() => start.isEnabled()).toBe(true);

    await start.press("Enter");
    await checkFocus(cancel);
    const [saved] = await Promise.all([
      page.waitForResponse(endpoint),
      confirm.press("Enter"),
    ]);
    expect(saved.status()).toBe(200);
    expect(await saved.json()).toMatchObject({
      id: local.project,
      archived: true,
    });
    await button("Restaurar projeto").waitFor();
    expect(writes).toEqual([
      { archived: true, revision },
      { archived: true, revision: changed },
    ]);
    await checkWidth("Projeto arquivado");
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
