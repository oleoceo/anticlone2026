import { randomUUID } from "node:crypto";
import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import type { Page as CatalogPage } from "../apps/admin/pages.js";
import { startAdmin } from "../apps/admin/server.js";
import { closeResources } from "./close-resources.js";

test("T5 • pausa e retomada individuais preservam foco e página irmã em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const project = randomUUID();
  const id = randomUUID();
  const sibling = randomUUID();
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    await db.query(
      "INSERT INTO projects(id,name,original_origin) VALUES ($1,'Pausa T5','http://127.0.0.1:5010')",
      [project],
    );
    cleanup.unshift(() =>
      db.query("DELETE FROM projects WHERE id=$1", [project]),
    );
    await db.query(
      `INSERT INTO pages(id,project_id,path,name) VALUES
       ($1,$3,'/vendas','Oferta'),($2,$3,'/','Oferta')`,
      [id, sibling, project],
    );
    cleanup.unshift(() =>
      db.query("DELETE FROM pages WHERE project_id=$1", [project]),
    );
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
    async function openProject() {
      await page.locator(".dashboard .metrics").waitFor();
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
    }
    const catalog = page.getByRole("region", { name: "Páginas originais" });
    const cards = catalog.getByRole("article");
    const target = cards.filter({ hasText: id });
    const other = cards.filter({ hasText: sibling });
    const pause = "Pausar proteção";
    const resume = "Retomar proteção";
    const notice = "Proteção pausada nesta página.";
    const control = (paused: boolean) =>
      target.getByRole("button", {
        name: paused ? resume : pause,
        exact: true,
      });
    const list = admin.url + "/projects/" + project + "/pages";
    const endpoint = list + "/" + id + "/pause";
    const writes: string[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST") writes.push(req.url());
    });

    async function checkCards(paused: boolean) {
      await control(paused).waitFor();
      expect(await target.getByText(notice, { exact: true }).count()).toBe(
        paused ? 1 : 0,
      );
      await other.getByRole("button", { name: pause, exact: true }).waitFor();
      expect(await other.getByText(notice, { exact: true }).count()).toBe(0);
      const overflow = await page.evaluate(
        () =>
          Math.max(
            document.body.scrollWidth,
            document.documentElement.scrollWidth,
          ) - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    }

    async function load(paused: boolean) {
      await openProject();
      const [response] = await Promise.all([
        page.waitForResponse(
          (res) => res.url() === list && res.request().method() === "GET",
        ),
        catalog
          .getByRole("button", { name: "Ver páginas", exact: true })
          .press("Enter"),
      ]);
      expect(response.status()).toBe(200);
      const rows: CatalogPage[] = await response.json();
      const current = rows.find((row) => row.id === id);
      const unchanged = rows.find((row) => row.id === sibling);
      if (!current || !unchanged) throw Error("Catálogo incompleto");
      await checkCards(paused);
      return { current, unchanged };
    }

    async function toggle(revision: string, paused: boolean) {
      const trigger = control(!paused);
      await expect.poll(() => trigger.isEnabled()).toBe(true);
      await trigger.focus();
      const [response] = await Promise.all([
        page.waitForResponse(
          (res) => res.url() === endpoint && res.request().method() === "POST",
        ),
        page.keyboard.press("Enter"),
      ]);
      expect(response.ok()).toBe(true);
      expect(response.request().postDataJSON()).toStrictEqual({
        revision,
        paused,
      });
      await expect
        .poll(() =>
          control(paused).evaluate(
            (el) =>
              el === document.activeElement && el.matches(":focus-visible"),
          ),
        )
        .toBe(true);
      await checkCards(paused);
    }

    const initial = await load(false);
    await toggle(initial.current.revision, true);
    expect(writes).toEqual([endpoint]);
    await page.reload();
    const paused = await load(true);
    expect(paused.current.revision).not.toBe(initial.current.revision);
    expect(paused.unchanged).toEqual(initial.unchanged);

    await toggle(paused.current.revision, false);
    await page.reload();
    const resumed = await load(false);
    expect(resumed.current.revision).not.toBe(paused.current.revision);
    expect(resumed.unchanged).toEqual(initial.unchanged);
    expect(writes).toEqual([endpoint, endpoint]);
    for (const status of [409, 404]) {
      if (status === 409)
        await db.query(
          "UPDATE pages SET revision=gen_random_uuid() WHERE id=$1",
          [id],
        );
      else
        await db.query("UPDATE projects SET archived=true WHERE id=$1", [
          project,
        ]);
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) => r.url() === endpoint && r.request().method() === "POST",
        ),
        control(false).press("Enter"),
      ]);
      expect(response.status()).toBe(status);
      await expect
        .poll(() => page.evaluate(() => document.activeElement?.id))
        .toBe("section-pages");
      if (status === 409) await checkCards(false);
    }
    expect(writes).toHaveLength(4);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
