import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • histórico privado de endpoints após salvar em 360 px", async () => {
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
      timezoneId: "America/Sao_Paulo",
    });
    page.setDefaultTimeout(5000);
    const path = `${admin.url}/projects/${local.project}/installations/${local.id}/endpoints`;
    const url = path + "/history";
    expect((await page.request.get(url)).status()).toBe(401);
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Meus projetos" })
      .click();
    for (const id of [local.project, local.id]) {
      const outside = url.replace(id, crypto.randomUUID());
      expect((await page.request.get(outside)).status()).toBe(404);
    }
    const projects = page.getByRole("region", { name: "Lista de projetos" });
    await projects.getByLabel("Buscar projetos").fill(local.project);
    await projects
      .getByRole("button")
      .filter({ hasText: local.project })
      .click();
    await page
      .getByRole("tab", { name: "Instalação", exact: true })
      .press("Enter");
    const editor = page.getByRole("region", {
      name: "Endpoints da instalação",
    });
    const button = (name: string) =>
      editor.getByRole("button", { name, exact: true });
    const history = editor.getByRole("region", {
      name: "Histórico de endpoints",
    });
    const empty = history.getByText("Nenhuma mudança registrada.", {
      exact: true,
    });
    async function readHistory(action: string) {
      const [response] = await Promise.all([
        page.waitForResponse(url),
        button(action).press("Enter"),
      ]);
      expect(response.status()).toBe(200);
      return response.json();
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

    await button("Ver endpoints da instalação").click();
    expect(await readHistory("Ver histórico de endpoints")).toEqual([]);
    await empty.waitFor();
    await checkWidth("Histórico vazio");

    await editor.getByLabel("Modo dos endpoints").selectOption("individual");
    await editor.getByLabel("Endpoint do Runtime").selectOption("alternate");
    expect(await editor.getByLabel("Endpoint do Legacy").inputValue()).toBe(
      "default",
    );
    // O rascunho ainda não representa uma alteração persistida.
    expect(await (await page.request.get(url)).json()).toEqual([]);
    const [saved] = await Promise.all([
      page.waitForResponse(
        (res) => res.url() === path && res.request().method() === "POST",
      ),
      button("Salvar endpoints").click(),
    ]);
    expect(saved.status()).toBe(200);
    const current = {
      mode: "individual",
      runtime: "alternate",
      legacy: "default",
    };
    const { revision } = await saved.json();
    expect(revision).not.toBe(saved.request().postDataJSON().revision);
    await editor.getByText(/Endpoints salvos/).waitFor();
    const changes = await readHistory("Ver histórico de endpoints");
    expect(changes).toEqual([
      {
        revision,
        changedAt: expect.any(String),
        previous: { mode: "shared", runtime: "default", legacy: "default" },
        current,
      },
    ]);
    const iso = new Date(changes[0].changedAt).toISOString();
    expect(changes[0].changedAt).toBe(iso);
    const card = history.getByRole("article");
    await card.waitFor();
    expect(await empty.count()).toBe(0);
    const stamp = card.locator("time");
    expect(await stamp.getAttribute("datetime")).toBe(iso);
    expect(await stamp.innerText()).toBe(
      iso.replace("T", " ").replace("Z", " UTC"),
    );
    expect(await card.innerText()).toMatch(/Runtime.*Padrão.*Alternativo/);
    expect(await card.innerText()).toMatch(/Modo.*Compartilhado.*Individual/);
    expect(await card.innerText()).not.toContain("Legacy");
    await checkWidth("Mudança salva");
    expect(await readHistory("Atualizar histórico de endpoints")).toEqual(
      changes,
    );
    await card.waitFor();
    expect(await card.count()).toBe(1);
    await checkWidth("Histórico atualizado");
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
