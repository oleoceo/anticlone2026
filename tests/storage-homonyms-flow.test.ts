import { chromium, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";

test("T4 • restauração de projetos homônimos por identidade em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const name = "Homônimos T4 " + crypto.randomUUID();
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
    async function prepare(project: typeof a) {
      const restore = button(project.id, "Restaurar projeto");
      const described = (label: string) =>
        card(project.id).getByRole("button", {
          name: label,
          description: new RegExp(project.id),
        });
      await described("Restaurar projeto").waitFor();
      await restore.focus();
      await focused(restore);
      const [response] = await Promise.all([
        page.waitForResponse(admin.url + "/projects/" + project.id),
        page.keyboard.press("Enter"),
      ]);
      expect(response.request().method()).toBe("GET");
      expect(response.status()).toBe(200);
      expect(await response.json()).toMatchObject({
        id: project.id,
        revision: project.revision,
        archived: true,
        name,
      });
      await focused(described("Cancelar"));
      await described("Confirmar restauração").waitFor();
      await card(project.id)
        .getByText(project.origin, { exact: true })
        .waitFor();
    }
    await card(a.id).waitFor();
    expect(await homonyms.count()).toBe(2);
    const posts: string[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST") posts.push(req.url());
    });
    await prepare(a);
    await page.keyboard.press("Enter");
    await focused(button(a.id, "Restaurar projeto"));
    expect(posts).toEqual([]);

    await prepare(b);
    await page.keyboard.press("Tab");
    await focused(button(b.id, "Confirmar restauração"));
    expect(posts).toEqual([]);
    const endpoint = admin.url + "/projects/" + b.id + "/archive";
    const [response] = await Promise.all([
      page.waitForResponse((res) => res.request().method() === "POST"),
      page.keyboard.press("Enter"),
    ]);
    expect(response.url()).toBe(endpoint);
    expect(response.request().postDataJSON()).toEqual({
      archived: false,
      revision: b.revision,
    });
    expect(response.status()).toBe(200);
    const restored = await response.json();
    expect(restored).toMatchObject({
      id: b.id,
      archived: false,
      revision: expect.any(String),
    });
    expect(restored.revision).not.toBe(b.revision);
    await focused(heading);
    expect(await card(b.id).count()).toBe(0);
    await button(a.id, "Restaurar projeto").waitFor();
    expect(posts).toEqual([endpoint]);

    for (const project of [a, b]) {
      const saved = await db.query(
        `SELECT name, original_origin, archived, revision FROM projects WHERE id=$1`,
        [project.id],
      );
      expect(saved.rows).toEqual([
        {
          name,
          original_origin: project.origin,
          archived: project.id === a.id,
          revision: project.id === a.id ? a.revision : restored.revision,
        },
      ]);
      const incidents = await db.query(
        "SELECT id, hostname FROM incidents WHERE project_id=$1",
        [project.id],
      );
      expect(incidents.rows).toEqual([
        { id: project.incident, hostname: project.hostname },
      ]);
    }
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
