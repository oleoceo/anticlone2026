import { chromium } from "@playwright/test";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { createApp } from "../apps/public/app.js";
import { Pool } from "pg";
test("T4 • listener separado, origem, login, CSRF e revogação", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const { app, key, url } = await startAdmin(db, async () => ({
    sources: [{ source: "legacy", version: "1.0.0", total: 2 }],
    incidents: [],
  }));

  const api = await createApp(db);
  const browser = await chromium.launch();
  try {
    expect((await api.inject("/report")).statusCode).toBe(404);
    const page = await browser.newPage();
    for (const path of ["/live", "/ready"])
      expect((await page.request.get(url + path)).status()).toBe(404);
    expect((await page.request.get(url + "/report")).status()).toBe(401);
    expect(
      (
        await page.request.post(url + "/session", {
          data: { key },
          headers: { Origin: "http://127.0.0.1:4331" },
        })
      ).status(),
    ).toBe(403);
    await page.goto(url);
    await page.getByLabel("Chave local").fill("incorreta");
    await page.getByText("Entrar").click();
    await page.getByText("Chave recusada").waitFor({ timeout: 4000 });
    await page.getByLabel("Chave local").fill(key);
    await page.getByText("Entrar").click();
    await page.getByRole("button", { name: "Configurações" }).click();
    await page
      .getByRole("heading", { name: "Diagnóstico da cópia" })
      .waitFor({ timeout: 4000 });
    expect(
      await page
        .getByRole("region", { name: "Diagnóstico da cópia" })
        .getByRole("article")
        .textContent(),
    ).toContain("legacy");
    const [cookie] = await page.context().cookies();
    expect(cookie).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "Strict",
    });
    expect(
      await page.evaluate(
        async () => (await fetch("/logout", { method: "POST" })).status,
      ),
    ).toBe(403);
    await page.getByText("Sair").click();
    await page.getByLabel("Chave local").waitFor({ timeout: 4000 });
    await page.context().addCookies([cookie]);
    expect((await page.request.get(url + "/report")).status()).toBe(401);
  } finally {
    await browser.close();
    await app.close();
    await api.close();
    await db.end();
  }
}, 20000);
