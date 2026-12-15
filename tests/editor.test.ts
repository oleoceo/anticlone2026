import { chromium } from "@playwright/test";
import { expect, test } from "vitest";
import { Pool } from "pg";
import { startAdmin } from "../apps/admin/server.js";
import { createApp } from "../apps/public/app.js";

test("T4 • edição privada, rascunho concorrente e parâmetros comerciais", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const { app, key, url } = await startAdmin(db, async () => ({
    sources: [],
    incidents: [],
  }));
  const api = await createApp(db);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 360, height: 760 },
    });
    page.setDefaultTimeout(5000);
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const name = page.getByLabel("Nome do projeto");
    const ticket = page.getByLabel(/Ticket médio/);
    const rate = page.getByLabel(/Taxa de conversão/);
    const origin = { Origin: url };
    const request = page.request;
    const path = "/projects/" + crypto.randomUUID() + "/edit";
    expect((await api.inject({ url: path, method: "POST" })).statusCode).toBe(
      404,
    );
    expect((await request.post(url + path, { headers: origin })).status()).toBe(
      401,
    );
    const privatePages = url + "/projects/" + crypto.randomUUID() + "/pages";
    expect((await request.get(privatePages)).status()).toBe(401);
    expect(
      (
        await request.post(privatePages, {
          headers: origin,
          data: { path: "/" },
        })
      ).status(),
    ).toBe(401);
    await page.goto(url);
    await page.getByLabel("Chave local").fill(key);
    await button("Entrar").click();
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Meus projetos" })
      .click();
    await button("+ Novo projeto").click();
    await name.fill("Oferta edição");
    await page.getByLabel("Origem original").fill("127.0.0.1:5600");
    await ticket.fill("97,01");
    await rate.fill("0");
    await button("Cadastrar projeto").click();
    await page.getByText("R$ 97,01").waitFor();
    await page.getByText("0,00%", { exact: true }).waitFor();
    const id = await page.locator("code").innerText();
    const project = url + "/projects/" + id;
    const edit = project + "/edit";
    const read = async () => await (await request.get(project)).json();
    const install = crypto.randomUUID(),
      incident = crypto.randomUUID();
    await db.query("INSERT INTO installations(id,project_id) VALUES ($1,$2)", [
      install,
      id,
    ]);
    await db.query(
      "INSERT INTO incidents(id,project_id,hostname) VALUES ($1,$2,'127.0.0.1')",
      [incident, id],
    );
    const before = await read();
    expect(before).toMatchObject({ ticketCents: 9701, conversionBps: 0 });
    const csrf = (await (await request.get(url + "/report")).json()).csrf;
    const headers = { ...origin, "X-CSRF-Token": csrf };
    const data = {
      name: "Outra aba",
      description: "Descrição concorrente",
      revision: before.revision,
    };
    expect((await request.post(edit, { headers: origin, data })).status()).toBe(
      403,
    );
    expect(
      (
        await request.post(edit, {
          headers,
          data: { ...data, originalOrigin: "http://127.0.0.1:4499" },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await request.post(edit, {
          headers,
          data: { ...data, conversion: "101" },
        })
      ).status(),
    ).toBe(400);
    await button("Editar projeto").click();
    await name.fill("Cancelado");
    await button("Cancelar").click();
    expect((await read()).revision).toBe(before.revision);
    await button("Editar projeto").click();
    await name.fill("Rascunho");
    expect((await request.post(edit, { headers, data })).status()).toBe(200);
    await button("Salvar alterações").click();
    await page.getByText(/Outra edição foi salva/).waitFor();
    expect(await name.inputValue()).toBe("Rascunho");
    expect(await read()).toMatchObject({
      ...data,
      revision: expect.any(String),
      ticketCents: 9701,
      conversionBps: 0,
    });
    await button("Descartar rascunho e recarregar").click();
    await page.getByRole("heading", { name: "Outra aba" }).waitFor();
    await button("Editar projeto").click();
    await name.fill("Atualizado T4");
    await page.getByLabel(/Descrição/).fill("Dados atualizados");
    await ticket.fill("");
    await rate.fill("5,001");
    await button("Salvar alterações").click();
    await page.getByText(/Confira o ticket/).waitFor();
    await rate.fill("5.25");
    await page.getByLabel("Pausar alertas locais").check();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await button("Salvar alterações").click();
    await page.getByRole("heading", { name: "Atualizado T4" }).waitFor();
    expect(await read()).toMatchObject({
      id,
      originalOrigin: before.originalOrigin,
      description: "Dados atualizados",
      ticketCents: null,
      conversionBps: 525,
      alertsPaused: true,
    });
    expect((await read()).installations[0].id).toBe(install);
    expect(
      (await (await request.get(project + "/incidents")).json())[0].id,
    ).toBe(incident);
    await page.reload();
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Meus projetos" })
      .click();

    await page.getByRole("button", { name: /Atualizado T4/ }).click();
    await page.getByText("5,25%").waitFor();
    await page.getByText("Alertas locais pausados").waitFor();
    await db.query(
      "INSERT INTO outbox (installation_id,incident_id) VALUES($1,$2)",
      [install, incident],
    );
    for (const route of ["incidents", "alerts"])
      expect(
        (await (await request.get(project + "/" + route)).json())[0].delivery,
      ).toBe("Fila pausada");
    await button("Editar projeto").click();
    await page.getByLabel("Pausar alertas locais").uncheck();
    await button("Salvar alterações").click();
    await page.getByText("Alertas locais ativos").waitFor();
    expect((await read()).alertsPaused).toBe(false);
    for (const route of ["incidents", "alerts"])
      expect(
        (await (await request.get(project + "/" + route)).json())[0].delivery,
      ).toBe("Na fila");
    await page.getByText("Não informado", { exact: true }).waitFor();
    const catalog = page.getByRole("region", { name: "Páginas originais" });
    const pages = project + "/pages";
    for (const method of ["GET", "POST"] as const)
      expect(
        (await api.inject({ url: "/projects/" + id + "/pages", method }))
          .statusCode,
      ).toBe(404);
    expect(
      (
        await request.post(pages, { headers: origin, data: { path: "/" } })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.post(pages, {
          headers,
          data: { path: "https://other.test/" },
        })
      ).status(),
    ).toBe(400);
    await page
      .getByRole("tab", { name: "Conversões", exact: true })
      .press("Enter");
    await button("Ver páginas").click();
    await catalog.getByText("Nenhuma página cadastrada.").waitFor();
    const field = catalog.getByLabel("Caminho da página");
    await field.fill("/oferta?origem=teste");
    await button("Cadastrar página").click();
    await page.getByText("Confira o caminho da página.").waitFor();
    expect(await field.inputValue()).toBe("/oferta?origem=teste");
    await field.fill("/oferta");
    await button("Cadastrar página").click();
    await catalog.getByText(before.originalOrigin + "/oferta").waitFor();
    const [entry] = await (await request.get(pages)).json();
    expect(
      await (
        await request.post(pages, { headers, data: { path: "/oferta" } })
      ).json(),
    ).toEqual(entry);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const editPageUrl = pages + "/" + entry.id + "/edit";
    const changePage = { name: "Sessão vizinha", revision: entry.revision };
    expect(
      (
        await request.post(editPageUrl, { headers: origin, data: changePage })
      ).status(),
    ).toBe(403);
    expect(
      (await api.inject({ url: new URL(editPageUrl).pathname, method: "POST" }))
        .statusCode,
    ).toBe(404);
    await button("Editar nome").click();
    const pageName = catalog.getByLabel("Nome da página");
    await pageName.fill("  Oferta especial  ");
    expect(
      (await request.post(editPageUrl, { headers, data: changePage })).status(),
    ).toBe(200);
    await button("Salvar nome").click();
    await page.getByText(/O nome mudou em outra sessão/).waitFor();
    await button("Atualizar páginas").click();
    await catalog.getByText("Nome atual · Sessão vizinha").waitFor();
    expect(await pageName.inputValue()).toBe("  Oferta especial  ");
    await button("Manter meu rascunho").click();
    await button("Salvar nome").click();
    await catalog.getByText("Oferta especial", { exact: true }).waitFor();
    const search = catalog.getByLabel("Buscar páginas");
    await search.fill("ESPECIAL");
    await catalog.getByText(entry.id).waitFor();
    const filter = catalog.getByLabel("Filtrar páginas");
    const clear = button("Limpar filtros de páginas");
    const articles = catalog.getByRole("article");
    await search.fill("  /OFERTA ");
    await filter.selectOption("manual");
    await db.query(
      "INSERT INTO pages(project_id,path,first_served_at,last_served_at) VALUES ($1,'/inicio',now(),now())",
      [id],
    );
    await button("Atualizar páginas").click();
    await catalog.getByText("Páginas exibidas · 1 de 2").waitFor();
    expect(await search.inputValue()).toBe("  /OFERTA ");
    expect(await filter.inputValue()).toBe("manual");
    await articles.getByText(entry.id).waitFor();
    await filter.selectOption("served");
    await catalog.getByText("Páginas exibidas · 0 de 2").waitFor();
    await catalog.getByText(/Nenhuma página encontrada/).waitFor();
    expect(await catalog.getByText("Nenhuma página cadastrada.").count()).toBe(
      0,
    );
    expect(await articles.count()).toBe(0);
    await search.fill(before.originalOrigin + "/inicio");
    await articles.getByText("Servida pelo original").waitFor();
    await clear.click();
    expect(await search.inputValue()).toBe("");
    expect(await filter.inputValue()).toBe("all");
    expect(await articles.count()).toBe(2);
    await filter.selectOption("manual");
    expect(await articles.count()).toBe(1);
    await articles.getByText(entry.id).waitFor();
    const pageArchive = pages + "/" + entry.id + "/archive";
    expect(
      (
        await request.post(pageArchive, {
          headers: origin,
          data: { revision: entry.revision, archived: true },
        })
      ).status(),
    ).toBe(403);
    expect(
      (await api.inject({ url: new URL(pageArchive).pathname, method: "POST" }))
        .statusCode,
    ).toBe(404);
    await button("Arquivar página").click();
    await catalog
      .getByRole("button", { name: "Cancelar", exact: true })
      .click();
    await button("Arquivar página").click();
    await button("Confirmar arquivamento da página").click();
    await catalog.getByText("Página arquivada", { exact: true }).waitFor();
    expect(await button("Editar nome").count()).toBe(0);
    await filter.selectOption("archived");
    await button("Atualizar páginas").click();
    await catalog.getByText(entry.id).waitFor();
    await button("Restaurar página").click();
    await button("Confirmar restauração da página").click();
    await catalog.getByText(/Nenhuma página encontrada/).waitFor();
    await clear.click();
    await catalog.getByText("Oferta especial", { exact: true }).waitFor();
    const archive = project + "/archive";
    const current = await read();
    const change = { archived: true, revision: current.revision };
    expect(
      (await request.post(archive, { headers: origin, data: change })).status(),
    ).toBe(403);
    await page.getByRole("tab", { name: "Resumo", exact: true }).press("Enter");
    await button("Arquivar projeto").click();
    await button("Manter como está").click();
    expect((await read()).archived).toBe(false);
    await button("Arquivar projeto").click();
    await button("Confirmar arquivamento").click();
    await button("Restaurar projeto").waitFor();
    expect(await button("Editar projeto").count()).toBe(0);
    await page
      .getByRole("tab", { name: "Instalação", exact: true })
      .press("Enter");
    expect(await button("Nova instalação").count()).toBe(0);
    const stored = await read();
    expect(stored.archived).toBe(true);
    await page
      .getByRole("tab", { name: "Conversões", exact: true })
      .press("Enter");
    await button("Ver páginas").click();
    await catalog.getByText(entry.id).waitFor();
    expect(await field.count()).toBe(0);
    expect(await button("Editar nome").count()).toBe(0);
    await catalog.getByText("Oferta especial", { exact: true }).waitFor();
    expect(await filter.inputValue()).toBe("all");
    await search.fill(entry.id.toUpperCase());
    expect(await articles.count()).toBe(1);
    await articles.getByText(entry.id).waitFor();
    await clear.click();
    await filter.selectOption("served");
    expect(await articles.count()).toBe(1);
    await articles.getByText("/inicio", { exact: true }).waitFor();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      (
        await request.post(pages, { headers, data: { path: "/nova" } })
      ).status(),
    ).toBe(404);
    expect(
      (
        await request.post(edit, {
          headers,
          data: { ...data, revision: stored.revision },
        })
      ).status(),
    ).toBe(409);
    expect(
      (
        await request.post(project + "/installations", {
          headers,
          data: { requestId: crypto.randomUUID() },
        })
      ).status(),
    ).toBe(404);
    expect(
      (await request.post(archive, { headers, data: change })).status(),
    ).toBe(409);
    await page
      .getByRole("tab", { name: "Incidentes", exact: true })
      .press("Enter");
    await button("Ver incidentes").click();
    await page.getByText(/Fila pausada/).waitFor();
    await page.reload();
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Meus projetos" })
      .click();

    const list = page.getByRole("region", { name: "Lista de projetos" });
    await list.getByLabel("Buscar projetos").fill(id);
    await list.getByText(/Nenhum projeto encontrado/).waitFor();
    await list
      .getByRole("combobox", { name: "Situação do projeto" })
      .selectOption("archived");
    await list.getByRole("button", { name: /Atualizado T4/ }).click();
    await button("Restaurar projeto").click();
    await button("Confirmar restauração").click();
    await button("Editar projeto").waitFor();
    expect(await read()).toMatchObject({
      archived: false,
      alertsPaused: false,
      id,
      conversionBps: 525,
    });
    expect(
      (await (await request.get(project + "/incidents")).json())[0].id,
    ).toBe(incident);
  } finally {
    await browser.close();
    await api.close();
    await app.close();
    await db.end();
  }
}, 30000);
