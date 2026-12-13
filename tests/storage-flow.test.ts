import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • restauração em Armazenamento após conflito de revisão em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const id = crypto.randomUUID();
    const name = "Arquivo T4 " + id;
    const revision = crypto.randomUUID();
    await db.query(
      "INSERT INTO projects(id, original_origin, name, archived, revision) VALUES ($1, $2, $3, true, $4)",
      [id, local.urls[1], name, revision],
    );
    const stale = crypto.randomUUID();
    await db.query(
      "INSERT INTO projects(id,original_origin,name,archived) VALUES($1,$2,$3,true)",
      [stale, local.urls[0], "Anterior " + stale],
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
      .getByRole("button", { name: "Configurações" })
      .click();

    const storage = page.getByRole("region", { name: "Armazenamento" });
    const heading = storage.getByRole("heading", {
      level: 2,
      name: "Armazenamento",
    });
    const articles = storage.getByRole("article");
    const card = articles.filter({ hasText: name });
    const restore = card.getByRole("button", { name: "Restaurar projeto" });
    const confirm = card.getByRole("button", { name: "Confirmar restauração" });
    const endpoint = admin.url + "/projects/" + id + "/archive";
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
    async function confirmRestore(expectedRevision: string, status: number) {
      const [response] = await Promise.all([
        page.waitForResponse(
          (res) => res.url() === endpoint && res.request().method() === "POST",
        ),
        confirm.press("Enter"),
      ]);
      expect(response.request().postDataJSON()).toEqual({
        archived: false,
        revision: expectedRevision,
      });
      expect(response.status()).toBe(status);
    }

    await restore.waitFor();
    expect(await articles.filter({ hasText: local.project }).count()).toBe(0);
    await checkWidth("Arquivo");
    const staleCard = articles.filter({ hasText: stale });
    await db.query(
      "UPDATE projects SET archived=false,revision=gen_random_uuid() WHERE id=$1",
      [stale],
    );
    const writes: string[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST" && req.url().endsWith("/archive"))
        writes.push(req.url());
    });
    await staleCard
      .getByRole("button", { name: "Restaurar projeto" })
      .press("Enter");
    await expect.poll(() => staleCard.count()).toBe(0);
    expect(writes).toEqual([]);
    await restore.press("Enter");
    await confirm.waitFor();
    await checkWidth("Confirmação");
    const cancel = card.getByRole("button", { name: "Cancelar" });
    await expect
      .poll(() => cancel.evaluate((el) => el === document.activeElement))
      .toBe(true);
    await cancel.press("Enter");
    await restore.waitFor();
    expect(writes).toEqual([]);
    await restore.press("Enter");
    await confirm.waitFor();

    // Outra sessão altera a revisão enquanto a confirmação está aberta.
    const changed = crypto.randomUUID();
    const update = await db.query(
      "UPDATE projects SET revision=$2 WHERE id=$1 AND archived AND revision=$3",
      [id, changed, revision],
    );
    expect(update.rowCount).toBe(1);
    const [refreshed] = await Promise.all([
      page.waitForResponse(admin.url + "/projects"),
      confirmRestore(revision, 409),
    ]);
    expect(refreshed.status()).toBe(200);
    await restore.waitFor();
    expect(
      (
        await db.query("SELECT archived, revision FROM projects WHERE id=$1", [
          id,
        ])
      ).rows,
    ).toEqual([{ archived: true, revision: changed }]);
    await checkWidth("Conflito");

    await restore.press("Enter");
    await confirmRestore(changed, 200);
    await expect.poll(() => card.count()).toBe(0);
    await expect
      .poll(() => heading.evaluate((el) => el === document.activeElement))
      .toBe(true);
    expect(
      (await db.query("SELECT archived FROM projects WHERE id=$1", [id])).rows,
    ).toEqual([{ archived: false }]);
    expect(writes).toEqual([endpoint, endpoint]);
    await checkWidth("Projeto restaurado");
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
