import { chromium, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • disponibilidade do kit por vínculo e arquivo em 360 px", async () => {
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
      local.kit,
    );
    cleanup.unshift(() => admin.app.close());
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
      timezoneId: "America/Sao_Paulo",
    });
    page.setDefaultTimeout(5000);
    const url = `${admin.url}/projects/${local.project}/installations/${local.id}/kit`;
    async function enter(target: Locator) {
      await target.waitFor();
      await expect.poll(() => target.isEnabled()).toBe(true);
      await target.press("Enter");
    }
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await enter(page.getByRole("button", { name: "Entrar" }));
    await page.locator(".dashboard .metrics").waitFor();
    await enter(
      page
        .getByRole("navigation", { name: "Principal" })
        .getByRole("button", { name: "Meus projetos" }),
    );
    const projects = page.getByRole("region", { name: "Lista de projetos" });
    await projects.getByLabel("Buscar projetos").fill(local.project);
    await enter(
      projects.getByRole("button").filter({ hasText: local.project }),
    );
    await page
      .getByRole("tab", { name: "Instalação", exact: true })
      .press("Enter");
    const installations = page.getByRole("region", {
      name: "Instalações do projeto",
    });
    const cards = installations.locator(":scope > article");
    const linked = cards.filter({ hasText: local.id });
    const kit = linked.getByRole("region", { name: "Kit de instalação" });
    const unlinkedNotice = "Instalação sem vínculo com o laboratório ativo.";
    const archivedNotice =
      "Kit indisponível enquanto o projeto estiver arquivado.";
    async function checkWidth(stage: string) {
      const overflow = await page.evaluate(
        () =>
          Math.max(
            document.body.scrollWidth,
            document.documentElement.scrollWidth,
          ) - document.documentElement.clientWidth,
      );
      expect(overflow, stage).toBeLessThanOrEqual(0);
    }
    const [response] = await Promise.all([
      page.waitForResponse(url),
      enter(kit.getByRole("button", { name: "Gerar kit" })),
    ]);
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({
      projectId: local.project,
      installationId: local.id,
    });
    await kit.getByLabel("Bloco principal").waitFor();
    await kit.getByLabel("Bloco independente").waitFor();
    expect(await linked.innerText()).not.toContain(unlinkedNotice);
    expect(await linked.innerText()).not.toContain(archivedNotice);
    await checkWidth("Kit ativo");

    const name = "Instalação irmã T4";
    await enter(installations.getByRole("button", { name: "Nova instalação" }));
    await installations.getByLabel("Nome da instalação").fill(name);
    await enter(
      installations.getByRole("button", { name: "Criar instalação" }),
    );
    const sibling = cards.filter({ hasText: name });
    async function checkSibling() {
      await sibling.getByText(unlinkedNotice).waitFor();
      await sibling
        .getByText("O kit está disponível apenas na instalação conectada.")
        .waitFor();
      expect(await sibling.innerText()).not.toContain(archivedNotice);
      expect(
        await sibling
          .getByRole("button", { name: /Gerar kit|Atualizar kit/ })
          .count(),
      ).toBe(0);
      expect(
        await sibling
          .getByRole("region", { name: "Kit de instalação" })
          .count(),
      ).toBe(0);
    }
    await checkSibling();
    await kit.waitFor();
    expect(await linked.innerText()).not.toContain(unlinkedNotice);
    await checkWidth("Instalações com e sem vínculo");

    await page.getByRole("tab", { name: "Resumo", exact: true }).press("Enter");
    const archive = page.getByRole("region", { name: "Arquivo do projeto" });
    await enter(archive.getByRole("button", { name: "Arquivar projeto" }));
    await enter(
      archive.getByRole("button", { name: "Confirmar arquivamento" }),
    );
    await archive.getByRole("button", { name: "Restaurar projeto" }).waitFor();
    await page
      .getByRole("tab", { name: "Instalação", exact: true })
      .press("Enter");
    await linked.getByText(archivedNotice).waitFor();
    expect(await linked.innerText()).not.toContain(unlinkedNotice);
    expect(await kit.count()).toBe(0);
    expect(
      await installations
        .getByRole("button", { name: /Gerar kit|Atualizar kit/ })
        .count(),
    ).toBe(0);
    await checkSibling();
    await checkWidth("Projeto arquivado");
    await page.getByRole("tab", { name: "Resumo", exact: true }).press("Enter");
    await enter(archive.getByRole("button", { name: "Restaurar projeto" }));
    await enter(archive.getByRole("button", { name: "Confirmar restauração" }));
    await archive.getByRole("button", { name: "Arquivar projeto" }).waitFor();
    await page
      .getByRole("tab", { name: "Instalação", exact: true })
      .press("Enter");
    await kit.getByRole("button", { name: "Gerar kit" }).waitFor();
    expect(await kit.locator("textarea").count()).toBe(0);
    await checkSibling();
    await checkWidth("Projeto restaurado");
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
