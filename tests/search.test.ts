import { chromium } from "@playwright/test";
import { expect, test } from "vitest";
import { Pool } from "pg";
import { startAdmin } from "../apps/admin/server.js";

test("T4 • busca por nome, origem e ID e cobertura por projeto", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const { app, key, url } = await startAdmin(db, async () => ({
    sources: [],
    incidents: [],
  }));
  const browser = await chromium.launch();
  const ids = Array.from({ length: 4 }, () => crypto.randomUUID());
  try {
    for (const [index, id] of ids.entries()) {
      await db.query(
        "INSERT INTO projects(id,name,original_origin) VALUES($1,'Lançamento T4',$2)",
        [id, "http://127.0.0.1:" + (6500 + index)],
      );
      if (!index) continue;
      const install = crypto.randomUUID();
      await db.query("INSERT INTO installations(id,project_id) VALUES($1,$2)", [
        install,
        id,
      ]);
      if (index < 2) continue;
      await db.query(
        "INSERT INTO observations(installation_id,event_id,source,payload) VALUES($1,gen_random_uuid(),'runtime','{}'),($1,gen_random_uuid(),'legacy','{}')",
        [install],
      );
      if (index === 2)
        await db.query(
          "INSERT INTO installations(id,project_id) VALUES(gen_random_uuid(),$1)",
          [id],
        );
    }
    const page = await browser.newPage({
      viewport: { width: 360, height: 760 },
    });
    page.setDefaultTimeout(5000);
    await page.goto(url);
    await page.getByLabel("Chave local").fill(key);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Meus projetos" })
      .click();
    const list = page.getByRole("region", { name: "Lista de projetos" });
    const search = list.getByLabel("Buscar projetos");
    const filter = list.getByLabel("Cobertura do projeto");
    const cards = list.locator(".project");
    await search.fill(" LANCAMENTO t4 ");
    expect(await cards.count()).toBe(4);
    for (const [index, value] of [
      "none",
      "unverified",
      "partial",
      "complete",
    ].entries()) {
      await filter.selectOption(value);
      expect(await cards.innerText()).toContain(ids[index]);
    }
    await search.fill(ids[0]);
    await list.getByText(/Nenhum projeto encontrado/).waitFor();
    await list.getByText("Limpar filtros").click();
    expect(await search.inputValue()).toBe("");
    expect(await filter.inputValue()).toBe("all");
    await search.fill("127.0.0.1:6502");
    expect(await cards.innerText()).toContain(ids[2]);
    await db.query(
      "DELETE FROM observations WHERE source='legacy' AND installation_id IN (SELECT id FROM installations WHERE project_id=$1)",
      [ids[2]],
    );
    await db.query(
      "INSERT INTO observations(installation_id,event_id,source,payload) SELECT id,gen_random_uuid(),'legacy','{}' FROM installations i WHERE project_id=$1 AND NOT EXISTS(SELECT FROM observations o WHERE o.installation_id=i.id)",
      [ids[2]],
    );
    await search.fill(ids[3].toUpperCase());
    await filter.selectOption("complete");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await cards.click();
    await page.getByText(ids[3], { exact: true }).waitFor();
    await page.route("**/projects", (r) => r.abort(), { times: 1 });
    await page.getByText("← Voltar").click();
    await page.getByText("Tentar novamente").click();
    await page.getByText("Tentar novamente").waitFor({ state: "hidden" });
    expect(await search.inputValue()).toBe(ids[3].toUpperCase());
    expect(await filter.inputValue()).toBe("complete");
    await search.fill(ids[2]);
    await filter.selectOption("partial");
    expect(await cards.innerText()).toContain(ids[2]);
    await list
      .getByText(/Lançamento T4/)
      .first()
      .waitFor();
  } finally {
    await browser.close();
    await app.close();
    await db.query(
      "DELETE FROM observations WHERE installation_id IN (SELECT id FROM installations WHERE project_id=ANY($1::uuid[]))",
      [ids],
    );
    await db.query(
      "DELETE FROM installations WHERE project_id=ANY($1::uuid[])",
      [ids],
    );
    await db.query("DELETE FROM projects WHERE id=ANY($1::uuid[])", [ids]);
    await db.end();
  }
}, 30000);
