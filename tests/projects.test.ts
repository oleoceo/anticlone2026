import { chromium } from "@playwright/test";
import { expect, test } from "vitest";
import { Pool } from "pg";
import { startAdmin } from "../apps/admin/server.js";
import { createApp } from "../apps/public/app.js";

test("T4 • cadastro e detalhes privados, ID estável, isolamento e limites", async () => {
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
    for (const path of ["/projects", "/projects/" + legacy]) {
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
    await page.getByLabel("Origem original").fill(data.originalOrigin);
    const response = page.waitForResponse(
      (r) => r.url() === projects && r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Cadastrar projeto" }).click();
    const created = await response;
    expect(created.status()).toBe(201);
    const { id } = await created.json();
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
    await page.getByRole("button", { name: /Projeto T4/ }).click();
    await page.getByText("Runtime 0 · Legacy 1").waitFor({ timeout: 4000 });
    expect(await page.locator("code").allTextContents()).toEqual([id, own]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(
      await (await request.get(projects + "/" + legacy)).json(),
    ).toMatchObject({
      name: "Projeto sem nome",
      installations: [{ id: foreign, runtime: 1, legacy: 0 }],
    });
    for (const unknown of ["bad-id", crypto.randomUUID()])
      expect((await request.get(projects + "/" + unknown)).status()).toBe(404);
    const named = { ...data, name: "a".repeat(80) };
    const first = await request.post(projects, { headers: auth, data: named });
    const second = await request.post(projects, { headers: auth, data: named });
    expect([first.status(), second.status()]).toEqual([201, 201]);
    expect((await first.json()).id).not.toBe((await second.json()).id);
    await page.context().clearCookies();
    await page.getByRole("button", { name: "Diagnóstico da cópia" }).click();
    await page.getByLabel("Chave local").fill(key);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page
      .getByRole("heading", { name: "Meus projetos" })
      .waitFor({ timeout: 4000 });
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
