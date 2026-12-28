import { chromium, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { createPage } from "../apps/admin/pages.js";
import { recordServedPage } from "../apps/lab/discovery.js";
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
    const blockedRequests: string[] = [];
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (path.endsWith("/ctas/discovery") || path.endsWith("/kit"))
        blockedRequests.push(path);
    });
    const button = (scope: Locator, name: string) =>
      scope.getByRole("button", { name, exact: true });
    const tab = (name: string) =>
      enter(page.getByRole("tab", { name, exact: true }));
    await enter(
      page.getByRole("button", { name: "+ Novo projeto", exact: true }),
    );
    await page
      .getByLabel("Nome do projeto", { exact: true })
      .fill("Projeto manual T4");
    await page.getByLabel("Origem original").fill("127.0.0.1:56266");
    const [created] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url() === admin.url + "/projects" &&
          r.request().method() === "POST",
      ),
      enter(page.getByRole("button", { name: "Cadastrar projeto" })),
    ]);
    expect(created.status()).toBe(201);
    const project = (await created.json()).id;
    const catalog = page.getByRole("region", { name: "Páginas originais" });
    const ctas = catalog.getByRole("region", { name: "CTAs da página" });
    async function openManualCtas(panel = ctas) {
      await enter(button(panel, "Ver CTAs"));
      await panel
        .getByText(/Você pode cadastrar os CTAs manualmente/)
        .waitFor();
      expect(await panel.innerText()).not.toContain(
        "Abra esta página no laboratório original",
      );
      expect(await button(panel, "Usar link").count()).toBe(0);
    }
    await tab("Conversões");
    await enter(button(catalog, "Ver páginas"));
    await catalog
      .getByText("Nenhuma página cadastrada.", { exact: true })
      .waitFor();
    await catalog.getByLabel("Caminho da página").fill("/vendas");
    await enter(button(catalog, "Cadastrar página"));
    await openManualCtas();
    await ctas
      .getByRole("combobox", { name: "Link da página", exact: true })
      .selectOption("/checkout");
    await ctas.getByLabel("Nome do CTA", { exact: true }).fill("Oferta manual");
    await ctas
      .getByRole("textbox", { name: "Destino oficial", exact: true })
      .fill("/checkout/premium");
    await enter(button(ctas, "Salvar CTA"));
    await ctas.getByText("Oferta manual", { exact: true }).waitFor();
    await checkWidth("CTA manual sem vínculo");

    await tab("Instalação");
    const guidance = installations.getByText(
      /Criar uma instalação não libera o kit/,
    );
    await guidance.waitFor();
    await enter(button(installations, "Nova instalação"));
    await installations.getByLabel("Nome da instalação").fill("Manual T4");
    const base = admin.url + "/projects/" + project + "/installations";
    const [registered] = await Promise.all([
      page.waitForResponse(
        (r) => r.url() === base && r.request().method() === "POST",
      ),
      enter(button(installations, "Criar instalação")),
    ]);
    expect(registered.ok()).toBe(true);
    const installation = (await registered.json()).id;
    await cards
      .filter({ hasText: installation })
      .getByText(unlinkedNotice)
      .waitFor();
    await guidance.waitFor();
    expect(
      await installations
        .getByRole("region", { name: "Kit de instalação" })
        .count(),
    ).toBe(0);
    const privateKit = base + "/" + installation + "/kit";
    expect((await page.request.get(privateKit)).status()).toBe(404);
    await checkWidth("Instalação sem vínculo");

    const back = page.getByRole("button", { name: "← Voltar", exact: true });
    await enter(back);
    await projects.getByLabel("Buscar projetos").fill(project);
    await enter(projects.getByRole("button").filter({ hasText: project }));
    await tab("Conversões");
    await enter(button(catalog, "Ver páginas"));
    await openManualCtas();
    await ctas.getByText("Oferta manual", { exact: true }).waitFor();
    await ctas
      .getByText("Link · /checkout → Destino · /checkout/premium", {
        exact: true,
      })
      .waitFor();
    expect(blockedRequests).toEqual([]);
    await enter(back);
    await projects.getByLabel("Buscar projetos").fill(local.project);
    await enter(
      projects.getByRole("button").filter({ hasText: local.project }),
    );
    const sales = await createPage(db, local.project, { path: "/vendas" });
    const root = await createPage(db, local.project, { path: "/" });
    if (!sales || !root) throw Error("Páginas vinculadas ausentes");
    const checkedAt = new Date();
    expect(
      await recordServedPage(
        db,
        local.id,
        local.urls[0],
        "/",
        checkedAt,
        [1, 0, 0],
      ),
    ).toBe(true);
    // A linked installation does not make arbitrary manual paths discoverable.
    await tab("Conversões");
    await enter(button(catalog, "Ver páginas"));
    await catalog.getByLabel("Caminho da página").fill("/oferta");
    const pagesPath = "/projects/" + local.project + "/pages";
    const [registeredPage] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url() === admin.url + pagesPath && r.request().method() === "POST",
      ),
      enter(button(catalog, "Cadastrar página")),
    ]);
    expect(registeredPage.ok()).toBe(true);
    const offer = await registeredPage.json();
    expect(offer).toMatchObject({ id: expect.any(String), path: "/oferta" });
    const offerCtas = catalog
      .getByRole("article")
      .filter({ hasText: offer.id })
      .getByRole("region", { name: "CTAs da página" });
    const ctaPath = pagesPath + "/" + offer.id + "/ctas";
    const [manualList] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url() === admin.url + ctaPath && r.request().method() === "GET",
      ),
      openManualCtas(offerCtas),
    ]);
    expect(manualList.status()).toBe(200);
    expect(
      await offerCtas.getByLabel("Nome do CTA", { exact: true }).isEditable(),
    ).toBe(true);
    await checkWidth("Página manual em projeto vinculado");

    const salesId = sales.id;
    const salesCard = catalog.getByRole("article").filter({ hasText: salesId });
    const instruction = "Abra esta página no laboratório original";
    async function readDiscovery(id: string) {
      const card = catalog.getByRole("article").filter({ hasText: id });
      const discoveryUrl = admin.url + pagesPath + "/" + id + "/ctas/discovery";
      const [result] = await Promise.all([
        page.waitForResponse(
          (r) => r.url() === discoveryUrl && r.request().method() === "GET",
        ),
        enter(button(card, "Ver CTAs")),
      ]);
      expect(result.status()).toBe(200);
      return result.json();
    }
    async function checkArchivedSales() {
      expect(await readDiscovery(salesId)).toEqual({
        checkedAt: null,
        links: [],
      });
      await salesCard
        .getByText(/Nenhuma leitura de links registrada/)
        .waitFor();
      expect(await salesCard.innerText()).not.toContain(instruction);
      expect(await button(salesCard, "Salvar CTA").count()).toBe(0);
    }
    await enter(button(salesCard, "Arquivar página"));
    await enter(button(salesCard, "Confirmar arquivamento da página"));
    await button(salesCard, "Restaurar página").waitFor();
    await checkArchivedSales();
    await checkWidth("Página arquivada sem leitura");
    await enter(button(salesCard, "Restaurar página"));
    await enter(button(salesCard, "Confirmar restauração da página"));
    await salesCard.getByText(instruction).waitFor();
    await tab("Instalação");
    expect(await guidance.count()).toBe(0);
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
    await tab("Conversões");
    await enter(button(catalog, "Ver páginas"));
    await checkArchivedSales();
    expect(await readDiscovery(root.id)).toEqual({
      checkedAt: checkedAt.toISOString(),
      links: [{ source: "/checkout", count: 1 }],
    });
    const rootCard = catalog.getByRole("article").filter({ hasText: root.id });
    await rootCard
      .getByText("/checkout · 1 ocorrência", { exact: true })
      .waitFor();
    expect(await button(rootCard, "Usar link").count()).toBe(0);
    await checkWidth("Histórico de links em projeto arquivado");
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
    expect(blockedRequests).not.toContain(ctaPath + "/discovery");
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
