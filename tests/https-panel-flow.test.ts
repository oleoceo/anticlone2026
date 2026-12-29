import { randomUUID } from "node:crypto";
import {
  chromium,
  expect as expectBrowser,
  type Locator,
} from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { closeResources } from "./close-resources.js";

test("T4 • vínculo HTTPS aparece apenas na instalação correspondente e ativa em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  const project = randomUUID();
  const installation = randomUUID();
  const sibling = randomUUID();
  const otherProject = randomUUID();
  const otherInstallation = randomUUID();
  const origins = {
    original: "https://original.example.test",
    copy: "https://copia.example.test",
  };
  const binding = { project, installation, ...origins };
  try {
    await db.query(
      "INSERT INTO projects(id, name, original_origin) VALUES ($1,'Projeto vinculado',$3),($2,'Outro projeto',$3)",
      [project, otherProject, origins.original],
    );
    cleanup.unshift(() =>
      db.query("DELETE FROM projects WHERE id IN ($1,$2)", [
        project,
        otherProject,
      ]),
    );
    await db.query(
      "INSERT INTO installations(id, project_id) VALUES ($1,$4),($2,$4),($3,$5)",
      [installation, sibling, otherInstallation, project, otherProject],
    );
    cleanup.unshift(() =>
      db.query("DELETE FROM installations WHERE project_id IN ($1,$2)", [
        project,
        otherProject,
      ]),
    );
    const admin = await startAdmin(
      db,
      null,
      0,
      Date.now,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      origins,
      binding,
    );
    cleanup.unshift(() => admin.app.close());
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
    });
    page.setDefaultTimeout(5000);
    const external: string[] = [];
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (new URL(url).origin === new URL(admin.url).origin)
        return route.continue();
      external.push(url);
      return route.abort();
    });

    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expectBrowser(
      page.getByRole("heading", { name: "Dashboard", exact: true }),
    ).toBeVisible();
    await expectBrowser(page.locator("#overview-status")).toHaveText(
      "Visão geral atualizada.",
    );

    const projects = page.getByRole("region", { name: "Lista de projetos" });
    const projectsHeading = page.getByRole("heading", {
      name: "Meus projetos",
      exact: true,
    });
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Meus projetos", exact: true })
      .click();
    await expectBrowser(projectsHeading).toBeVisible();

    async function openInstallation(id: string, name: string) {
      await projects
        .getByRole("searchbox", { name: "Buscar projetos", exact: true })
        .fill(id);
      await projects.locator("#project-" + id).click();
      await expectBrowser(
        page.getByRole("heading", { name, exact: true }),
      ).toBeVisible();
      const tab = page.getByRole("tab", { name: "Instalação", exact: true });
      await tab.click();
      await expectBrowser(tab).toHaveAttribute("aria-selected", "true");
    }
    const installations = page.getByRole("region", {
      name: "Instalações do projeto",
    });
    const card = (id: string) =>
      installations.locator(":scope > article").filter({ hasText: id });
    const bindingRegion = (scope: Locator) =>
      scope.getByRole("region", { name: "Vínculo de homologação HTTPS" });
    const back = page.getByRole("button", { name: "← Voltar", exact: true });

    await openInstallation(project, "Projeto vinculado");
    const visible = bindingRegion(card(installation));
    await visible.waitFor();
    expect(await visible.locator("dd").allTextContents()).toEqual([
      project,
      installation,
      origins.original,
      origins.copy,
    ]);
    await visible.getByText(/A ativação continua pendente/).waitFor();
    expect(await visible.getByRole("link").count()).toBe(0);
    await card(sibling).waitFor();
    expect(await bindingRegion(card(sibling)).count()).toBe(0);
    expect(
      await installations
        .getByRole("region", { name: "Kit de instalação" })
        .count(),
    ).toBe(0);
    const kit =
      admin.url +
      "/projects/" +
      project +
      "/installations/" +
      installation +
      "/kit";
    expect((await page.request.get(kit)).status()).toBe(404);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);

    await back.click();
    await expectBrowser(projectsHeading).toBeVisible();
    await openInstallation(otherProject, "Outro projeto");
    await card(otherInstallation).waitFor();
    expect(await bindingRegion(installations).count()).toBe(0);

    await db.query("UPDATE projects SET archived=true WHERE id=$1", [project]);
    await back.click();
    await expectBrowser(projectsHeading).toBeVisible();
    const situation = projects.getByRole("combobox", {
      name: "Situação do projeto",
    });
    await situation.selectOption("archived");
    await expectBrowser(situation).toHaveValue("archived");
    await openInstallation(project, "Projeto vinculado");
    await card(installation).waitFor();
    expect(await bindingRegion(installations).count()).toBe(0);
    expect(external).toEqual([]);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
