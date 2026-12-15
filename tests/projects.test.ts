import { chromium } from "@playwright/test";
import { expect, test } from "vitest";
import { Pool } from "pg";
import { startAdmin } from "../apps/admin/server.js";
import { createApp } from "../apps/public/app.js";

test("T4 • cadastro e detalhes privados, ID estável, isolamento e limites", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  let now = Date.now();
  const { app, key, url } = await startAdmin(
    db,
    async () => ({
      sources: [],
      incidents: [],
    }),
    0,
    () => now,
  );
  const api = await createApp(db);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 360, height: 760 },
    });
    const request = page.request;
    const projects = url + "/projects";
    const data = {
      name: "  Projeto T4  ",
      originalOrigin: "http://127.0.0.1:4567",
    };
    const headers = { Origin: url };
    const legacy = crypto.randomUUID();
    await db.query("INSERT INTO projects VALUES ($1,$2)", [
      legacy,
      "http://127.0.0.1:5001",
    ]);
    for (const path of [
      "/overview?days=7",
      "/projects",
      "/projects/" + legacy,
      "/projects/" + legacy + "/summary",
      "/projects/" + legacy + "/alerts",
    ]) {
      expect((await api.inject(path)).statusCode).toBe(404);
      expect((await request.get(url + path)).status()).toBe(401);
    }
    expect((await request.post(projects, { headers, data })).status()).toBe(
      401,
    );
    expect(
      (await api.inject({ method: "POST", url: "/projects", payload: data }))
        .statusCode,
    ).toBe(404);
    await page.goto(url);
    await page.getByLabel("Chave local").fill(key);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Meus projetos" })
      .click();
    await page.getByText("+ Novo projeto").click();
    expect((await request.post(projects, { headers, data })).status()).toBe(
      403,
    );
    const csrf = (await (await request.get(url + "/report")).json()).csrf;
    const auth = { ...headers, "X-CSRF-Token": csrf };
    expect(
      (
        await request.post(projects, {
          headers: { ...auth, Origin: "http://127.0.0.1:4331" },
          data,
        })
      ).status(),
    ).toBe(403);
    for (const invalid of [
      { name: "   " },
      { name: "x".repeat(81) },
      { id: legacy },
      { description: 42 },
      { description: null },
      { description: "a".repeat(501) },
      { description: "a\0b" },
      ...[
        "http://127.0.0.1:0",
        "http://127.0.0.1:80",
        "http://127.0.0.1:65536",
        "http://127.0.0.1:8080/",
        "https://outside.test",
      ].map((originalOrigin) => ({ originalOrigin })),
    ]) {
      expect(
        (
          await request.post(projects, {
            headers: auth,
            data: { ...data, ...invalid },
          })
        ).status(),
      ).toBe(400);
    }
    await page.getByLabel("Nome do projeto").fill(data.name);
    const originField = page.getByLabel("Origem original");
    const description = "Campanha <teste> & verão";
    const descriptionField = page.getByLabel(/Descrição/);
    await originField.fill("127.0.0.1:4567/path");
    await page.getByText("Cadastrar projeto").click();
    await page
      .getByText("Confira a origem local e a porta.")
      .waitFor({ timeout: 4000 });
    await originField.fill("127.0.0.1:4567/");
    await descriptionField.fill("  " + description + "  ");
    const response = page.waitForResponse(
      (r) => r.url() === projects && r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Cadastrar projeto" }).click();
    const created = await response;
    expect(created.status()).toBe(201);
    const { id } = await created.json();
    expect(await created.json()).toMatchObject({
      description,
      originalOrigin: data.originalOrigin,
    });
    expect(
      (await (await request.get(projects)).json()).find(
        (p: { id: string }) => p.id === id,
      ),
    ).not.toHaveProperty("description");
    await page
      .getByRole("tab", { name: "Instalação", exact: true })
      .press("Enter");
    await page
      .getByText("Nenhuma instalação vinculada.")
      .waitFor({ timeout: 4000 });
    expect(await page.locator("h1").innerText()).toBe("Projeto T4");
    expect(await page.locator("code").innerText()).toBe(id);
    const own = crypto.randomUUID(),
      foreign = crypto.randomUUID();
    await db.query("INSERT INTO installations VALUES ($1,$2),($3,$4)", [
      own,
      id,
      foreign,
      legacy,
    ]);
    await db.query(
      "INSERT INTO observations(installation_id,source,event_id,payload) VALUES ($1,'legacy',gen_random_uuid(),'{}'),($2,'runtime',gen_random_uuid(),'{}')",
      [own, foreign],
    );
    await page.reload();
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Meus projetos" })
      .click();

    await page.getByRole("button", { name: /Projeto T4/ }).click();
    await page
      .getByRole("tab", { name: "Instalação", exact: true })
      .press("Enter");
    await page.getByText("Runtime 0 · Legacy 1").waitFor({ timeout: 4000 });
    expect(await page.locator("code").allTextContents()).toEqual([id, own]);
    await page.getByRole("tab", { name: "Resumo", exact: true }).press("Enter");
    expect(await page.locator(".description").textContent()).toBe(description);
    expect(await page.locator(".description *").count()).toBe(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      await (await request.get(projects + "/" + legacy)).json(),
    ).toMatchObject({
      name: "Projeto sem nome",
      description: null,
      installations: [{ id: foreign, runtime: 1, legacy: 0 }],
    });
    for (const unknown of ["bad-id", crypto.randomUUID()])
      expect((await request.get(projects + "/" + unknown)).status()).toBe(404);
    await page.getByText("Consultar resumo").click();
    await page.locator(".metrics").waitFor({ timeout: 4000 });
    expect(await page.locator(".metrics strong").allTextContents()).toEqual([
      "0",
      "1",
      "0",
      "0",
    ]);
    await page.getByLabel("Período do resumo").selectOption("custom");
    await page.getByLabel("Início", { exact: true }).fill("2000-01-01");
    await page.getByLabel("Fim inclusivo").fill("2000-01-01");
    await page.getByText("Consultar resumo").click();
    await page.locator(".metrics").waitFor({ timeout: 4000 });
    expect(await page.locator(".metrics strong").allTextContents()).toEqual([
      "0",
      "0",
      "0",
      "0",
    ]);
    for (const invalid of ["invalid", crypto.randomUUID()])
      expect(
        (await request.get(projects + "/" + invalid + "/alerts")).status(),
      ).toBe(404);
    await page
      .getByRole("tab", { name: "Incidentes", exact: true })
      .press("Enter");
    const history = page.getByRole("region", { name: "Histórico de alertas" });
    await history.getByText("Ver alertas").click();
    await history
      .getByText("Nenhum alerta neste projeto.")
      .waitFor({ timeout: 4000 });
    const incident = crypto.randomUUID();
    const incidentPath = "/projects/" + id + "/incidents";
    await page.getByRole("button", { name: "Ver incidentes" }).press("Enter");
    await page
      .getByText("Nenhum incidente neste projeto.")
      .waitFor({ timeout: 4000 });
    await db.query(
      "INSERT INTO incidents(id,project_id,hostname) VALUES($1,$2,'127.0.0.1')",
      [incident, id],
    );
    await db.query(
      "INSERT INTO outbox(incident_id,attempted_at,sent_at) VALUES($1,now(),now())",
      [incident],
    );
    await history.getByText("Atualizar alertas").click();
    await history.getByText(/Entregue localmente/).waitFor({ timeout: 4000 });
    expect(await history.innerText()).toContain(incident);
    await page.route("**/projects/*/alerts", (route) => route.abort(), {
      times: 1,
    });
    await history.getByText("Atualizar alertas").click();
    await page.getByText("Serviço indisponível").waitFor({ timeout: 4000 });
    expect(await history.innerText()).toContain(incident);
    expect(
      await (await request.get(projects + "/" + legacy + "/alerts")).json(),
    ).toEqual([]);
    await db.query(
      "INSERT INTO incident_evidence SELECT $1,$2,installation_id,source,event_id FROM observations WHERE installation_id=$3",
      [id, incident, own],
    );
    expect(
      (
        await request.get(projects + "/" + legacy + "/incidents/" + incident)
      ).status(),
    ).toBe(404);
    expect((await api.inject(incidentPath)).statusCode).toBe(404);
    await page.getByRole("button", { name: "Atualizar incidentes" }).click();
    await page.getByRole("button", { name: /127.0.0.1 · Confirmado/ }).click();
    await page
      .getByText("Alerta · Entregue localmente")
      .waitFor({ timeout: 4000 });
    await page.getByText("Origem indisponível").waitFor({ timeout: 4000 });
    expect(
      await page
        .getByRole("region", { name: "Incidentes do projeto" })
        .innerText(),
    ).toContain(incident);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await db.query("DELETE FROM observations WHERE installation_id=$1", [own]);
    await page.getByRole("button", { name: "Atualizar incidentes" }).click();
    await page.getByRole("button", { name: /127.0.0.1 · Confirmado/ }).click();
    await page
      .getByText(/O incidente foi preservado/)
      .waitFor({ timeout: 4000 });
    const installPath = "/projects/" + id + "/installations";
    const post = { requestId: crypto.randomUUID(), name: "Oferta" };
    expect(
      (await request.post(url + installPath, { headers, data: post })).status(),
    ).toBe(403);
    expect(
      (await api.inject({ url: installPath, method: "POST", payload: post }))
        .statusCode,
    ).toBe(404);
    expect(
      (await request.get(url + installPath + "/" + foreign)).status(),
    ).toBe(404);
    expect(
      (
        await request.post(url + installPath, {
          headers: auth,
          data: { requestId: "no" },
        })
      ).status(),
    ).toBe(400);
    await page
      .getByRole("tab", { name: "Instalação", exact: true })
      .press("Enter");
    await page.getByText("Nova instalação").click();
    await page.getByLabel("Nome da instalação").fill("Oferta");
    const createdInstallation = page.waitForResponse(
      (r) => r.url() === url + installPath && r.request().method() === "POST",
    );
    await page.getByText("Criar instalação").click();
    const receipt = await createdInstallation;
    expect(receipt.status()).toBe(201);
    const saved = await receipt.json();
    const replay = receipt.request().postDataJSON();
    const repeated = await request.post(url + installPath, {
      headers: auth,
      data: replay,
    });
    expect(await repeated.json()).toEqual(saved);
    expect(
      (
        await request.post(url + installPath, {
          headers: auth,
          data: { ...replay, name: "outro" },
        })
      ).status(),
    ).toBe(409);
    const card = page.getByRole("article").filter({ hasText: "Oferta" });
    expect(await card.innerText()).toContain("Cobertura · Não verificada");
    const activityPath = installPath + "/" + saved.id + "/activity";
    expect((await api.inject(activityPath + "?hours=24")).statusCode).toBe(404);
    for (const query of [
      "",
      "hours=7",
      "hours=01",
      "hours=24&hours=1",
      "hours=24&extra=1",
    ])
      expect(
        (await request.get(url + activityPath + "?" + query)).status(),
      ).toBe(400);
    expect(
      (
        await request.get(
          projects +
            "/" +
            legacy +
            "/installations/" +
            saved.id +
            "/activity?hours=24",
        )
      ).status(),
    ).toBe(404);
    const activity = card.getByText("Consultar atividade");
    await activity.click();
    await card.getByText("Sem histórico disponível").waitFor({ timeout: 4000 });
    const verify = card.getByText("Verificar recebimentos");
    await verify.click();
    await card.getByText("Runtime · Sem registro").waitFor({ timeout: 4000 });
    await db.query(
      "INSERT INTO observations(installation_id,source,event_id,payload,received_at) VALUES($1,'legacy',gen_random_uuid(),'{\"test\":true}',now()-interval '2 hours')",
      [saved.id],
    );
    await card.getByLabel("Janela de atividade").selectOption("1");
    await activity.click();
    await card.getByText("Inativa na janela").waitFor({ timeout: 4000 });
    await card.getByLabel("Janela de atividade").selectOption("24");
    await activity.click();
    await card.getByText("Comunicação recente").waitFor({ timeout: 4000 });
    await card.getByText(/Legacy · Na janela/).waitFor({ timeout: 4000 });
    await db.query(
      "DELETE FROM observations WHERE installation_id=$1 AND payload ? 'test'",
      [saved.id],
    );
    await card.getByLabel("Janela de atividade").selectOption("168");
    await activity.click();
    await card.getByText("Sem histórico disponível").waitFor({ timeout: 4000 });
    await db.query(
      `INSERT INTO observations(installation_id,source,event_id,payload,received_at)
      VALUES ($1,'legacy',gen_random_uuid(),'{"context":"http","origin":"http://127.0.0.1:4550","artifactVersion":"1.1.0"}','2026-01-02'),
      ($1,'legacy',gen_random_uuid(),'{"context":"http","origin":"http://127.0.0.1:4500","artifactVersion":"1.0.0"}','2026-01-01')`,
      [saved.id],
    );
    await verify.click();
    await card.getByText(/Legacy · v1.1.0/).waitFor({ timeout: 4000 });
    expect(await card.innerText()).toContain("http://127.0.0.1:4550");
    expect(await card.innerText()).toContain("Runtime 0 · Legacy 2");
    expect(await card.innerText()).toContain("Cobertura · Parcial");
    expect(await card.locator("time").getAttribute("datetime")).toBe(
      "2026-01-02T00:00:00.000Z",
    );
    await db.query(
      "INSERT INTO observations(installation_id,source,event_id,payload,received_at) VALUES ($1,'runtime',gen_random_uuid(),'{}','2026-01-03T01:00:00+01')",
      [saved.id],
    );
    await verify.click();
    await card.getByText("Cobertura · Completa").waitFor({ timeout: 4000 });
    expect(await card.locator("time").allTextContents()).toEqual([
      "2026-01-03 00:00:00.000 UTC",
      "2026-01-02 00:00:00.000 UTC",
    ]);
    expect(
      (
        await request.get(
          projects + "/" + legacy + "/installations/" + saved.id,
        )
      ).status(),
    ).toBe(404);
    await page.reload();
    const dashboard = page.getByRole("region", { name: "Visão geral" });
    await dashboard.locator(".metrics").waitFor();
    for (const query of ["days=8", "days=7&days=30", "days=30&other=1"])
      expect((await request.get(url + "/overview?" + query)).status()).toBe(
        400,
      );
    expect(
      (
        await request.get(
          url + "/overview?days=7&project=" + crypto.randomUUID(),
        )
      ).status(),
    ).toBe(404);
    const filter = dashboard.getByLabel("Projeto do resumo");
    const refresh = dashboard.getByRole("button", {
      name: "Atualizar visão geral",
    });
    await filter.selectOption(legacy);
    await dashboard
      .getByText(/para consultar os filtros/)
      .waitFor({ timeout: 4000 });
    await refresh.click();
    await dashboard.getByText("Nenhum incidente aberto no período.").waitFor();
    const coverage = dashboard.getByRole("region", {
      name: "Cobertura das instalações",
    });
    expect(await coverage.innerText()).toContain("Parcial · 1");
    expect(await coverage.innerText()).toContain("Sem recebimento");
    await filter.selectOption(id);
    await dashboard.getByLabel("Período de abertura").selectOption("30");
    await refresh.click();
    await dashboard.getByText("ID do incidente", { exact: true }).click();
    await dashboard.getByText(incident).waitFor();
    expect(
      await dashboard.locator(".metrics strong").allTextContents(),
    ).toEqual(["1", "1", "1"]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(await coverage.innerText()).toContain("Completa · 1");
    expect(await coverage.innerText()).toContain("Não verificada · 1");
    await dashboard.getByText("Abrir projeto").click();
    await page
      .getByRole("tab", { name: "Instalação", exact: true })
      .press("Enter");
    await card.getByText("Cobertura · Completa").waitFor({ timeout: 4000 });
    await db.query("DELETE FROM observations WHERE installation_id=$1", [
      saved.id,
    ]);
    await verify.click();
    await card
      .getByText("Cobertura · Não verificada")
      .waitFor({ timeout: 4000 });
    expect(await card.locator("time").count()).toBe(0);
    expect(await card.locator("code").innerText({ timeout: 4000 })).toBe(
      saved.id,
    );
    const named = { ...data, name: "a".repeat(80) };
    const first = await request.post(projects, { headers: auth, data: named });
    const full = "🌱".repeat(500);
    const second = await request.post(projects, {
      headers: auth,
      data: { ...named, description: full },
    });
    expect((await second.json()).description).toBe(full);
    expect((await first.json()).description).toBeNull();
    expect([first.status(), second.status()]).toEqual([201, 201]);
    expect((await first.json()).id).not.toBe((await second.json()).id);
    now += 30 * 60_000;
    expect(
      (
        await request.post(url + installPath, { headers: auth, data: post })
      ).status(),
    ).toBe(401);
    expect(
      (await request.get(url + installPath + "/" + saved.id)).status(),
    ).toBe(401);
    for (const path of [
      "/projects/" + id + "/alerts",
      incidentPath,
      incidentPath + "/" + incident,
      "/projects/" + id + "/summary",
    ])
      expect((await request.get(url + path)).status()).toBe(401);
    await page.getByRole("button", { name: "Configurações" }).click();
    await page.getByLabel("Chave local").fill(key);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page
      .getByRole("heading", { name: "Dashboard" })
      .waitFor({ timeout: 4000 });
    for (const action of ["← Voltar", "Sair"]) {
      await page
        .getByRole("button", { name: "Meus projetos", exact: true })
        .click();
      await page.getByLabel("Buscar projetos").fill(id);
      await page
        .getByRole("region", { name: "Lista de projetos" })
        .locator(".project")
        .click();
      await page.getByRole("button", { name: "← Voltar" }).waitFor();
      now += 30 * 60_000;
      await page.getByRole("button", { name: action, exact: true }).click();
      await page.getByText("Sessão expirada. Entre novamente.").waitFor();
      expect(
        await page.getByRole("navigation", { name: "Principal" }).count(),
      ).toBe(0);
      await page.getByLabel("Chave local").fill(key);
      await page.getByRole("button", { name: "Entrar" }).click();
      await page
        .getByRole("region", { name: "Visão geral" })
        .locator(".metrics")
        .waitFor();
      expect(await page.getByText("Lista desatualizada.").count()).toBe(0);
    }
    await page.getByText("Sair").click();
    await page.getByLabel("Chave local").waitFor({ timeout: 4000 });
    expect((await request.get(projects + "/" + id)).status()).toBe(401);
  } finally {
    await browser.close();
    await api.close();
    await app.close();
    await db.end();
  }
}, 30000);
