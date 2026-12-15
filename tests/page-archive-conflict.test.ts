import { randomUUID } from "node:crypto";
import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";

test("T4 • arquivamento de página exige nova decisão após conflito de revisão", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const project = randomUUID();
  const id = randomUUID();
  const revision = randomUUID();
  const changed = randomUUID();
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    await db.query(
      "INSERT INTO projects(id,name,original_origin) VALUES ($1,'Arquivo T4','http://127.0.0.1:5010')",
      [project],
    );
    cleanup.unshift(() =>
      db.query("DELETE FROM projects WHERE id=$1", [project]),
    );
    await db.query(
      "INSERT INTO pages(id,project_id,path,name,revision) VALUES ($1,$2,'/oferta','Oferta inicial',$3)",
      [id, project, revision],
    );
    cleanup.unshift(() => db.query("DELETE FROM pages WHERE id=$1", [id]));
    const admin = await startAdmin(db, async () => ({
      sources: [],
      incidents: [],
    }));
    cleanup.unshift(() => admin.app.close());
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
    });
    page.setDefaultTimeout(5000);
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Meus projetos" })
      .click();
    await page.getByLabel("Buscar projetos").fill(project);
    await page
      .getByRole("region", { name: "Lista de projetos" })
      .getByRole("button")
      .filter({ hasText: project })
      .click();
    await page
      .getByRole("tab", { name: "Conversões", exact: true })
      .press("Enter");

    const catalog = page.getByRole("region", { name: "Páginas originais" });
    await catalog.getByRole("button", { name: "Ver páginas" }).click();
    const search = catalog.getByLabel("Buscar páginas");
    const filter = catalog.getByLabel("Filtrar páginas");
    await search.fill("/oferta");
    await filter.selectOption("manual");
    const card = catalog.getByRole("article").filter({ hasText: id });
    const button = (name: string) =>
      card.getByRole("button", { name, exact: true });
    const archive = button("Arquivar página");
    const cancel = button("Cancelar");
    const confirm = button("Confirmar arquivamento da página");
    const list = admin.url + "/projects/" + project + "/pages";
    const endpoint = list + "/" + id + "/archive";
    const writes: unknown[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST" && req.url() === endpoint)
        writes.push(req.postDataJSON());
    });
    async function decide() {
      await archive.press("Enter");
      await expect
        .poll(() => cancel.evaluate((el) => el === document.activeElement))
        .toBe(true);
    }
    async function submit() {
      const [response] = await Promise.all([
        page.waitForResponse(
          (res) => res.url() === endpoint && res.request().method() === "POST",
        ),
        confirm.press("Enter"),
      ]);
      return response.status();
    }
    const read = async () =>
      (
        await db.query(
          "SELECT name, archived, revision FROM pages WHERE project_id=$1 AND id=$2",
          [project, id],
        )
      ).rows[0];

    await card.getByText("Oferta inicial", { exact: true }).waitFor();
    await decide();
    const update = await db.query(
      "UPDATE pages SET name='Oferta revisada',revision=$3 WHERE id=$1 AND revision=$2 AND NOT archived",
      [id, revision, changed],
    );
    expect(update.rowCount).toBe(1);
    const [refresh, status] = await Promise.all([
      page.waitForResponse(
        (res) => res.url() === list && res.request().method() === "GET",
      ),
      submit(),
    ]);
    expect(status).toBe(409);
    expect(refresh.status()).toBe(200);
    expect(await refresh.json()).toMatchObject([
      { id, revision: changed, archived: false },
    ]);
    await card.getByText("Oferta revisada", { exact: true }).waitFor();
    await archive.waitFor();
    expect(await confirm.count()).toBe(0);
    expect(await search.inputValue()).toBe("/oferta");
    expect(await filter.inputValue()).toBe("manual");
    expect(await read()).toEqual({
      name: "Oferta revisada",
      archived: false,
      revision: changed,
    });

    await decide();
    await page.keyboard.press("Enter");
    await expect
      .poll(() => archive.evaluate((el) => el === document.activeElement))
      .toBe(true);
    await archive.waitFor();
    expect(writes).toEqual([{ archived: true, revision }]);

    await decide();
    expect(await submit()).toBe(200);
    await card.getByText("Página arquivada", { exact: true }).waitFor();
    expect(writes).toEqual([
      { archived: true, revision },
      { archived: true, revision: changed },
    ]);
    const saved = await read();
    expect(saved).toMatchObject({ name: "Oferta revisada", archived: true });
    expect(saved.revision).not.toBe(changed);
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
