import { randomBytes } from "node:crypto";
import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { configureLogin } from "../apps/admin/credentials.js";
import { startAdmin } from "../apps/admin/server.js";

test("T3 • configuração incompleta ou senha fraca não ativa acesso", async () => {
  expect(await configureLogin({})).toBeUndefined();
  const demo = { PREVIEW_USERNAME: "demo", PREVIEW_PASSWORD: "demo" };
  const account = {
    ADMIN_USERNAME: "operator",
    ADMIN_PASSWORD: randomBytes(24).toString("hex"),
  };
  expect(await configureLogin(demo)).toBeUndefined();
  expect(await configureLogin(account, "preview")).toBeUndefined();
  const check = await configureLogin({ ...demo, ...account }, "preview");
  expect(await check?.({ username: "demo", password: "demo" })).toBe(true);
  expect(
    await check?.({
      username: account.ADMIN_USERNAME,
      password: account.ADMIN_PASSWORD,
    }),
  ).toBe(false);
  for (const env of [
    { ADMIN_USERNAME: "admin" },
    { ADMIN_PASSWORD: "a".repeat(32) },
    { ADMIN_USERNAME: "admin", ADMIN_PASSWORD: "admin" },
  ])
    await expect(configureLogin(env)).rejects.toThrow();
});
test("T4 • conta privada em 360 px preserva sessão, CSRF e saída sem aceitar chave alternativa", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const username = "gestor";
  const password = randomBytes(24).toString("hex");
  const check = await configureLogin({
    ADMIN_USERNAME: username,
    ADMIN_PASSWORD: password,
  });
  const admin = await startAdmin(
    db,
    null,
    0,
    Date.now,
    undefined,
    undefined,
    undefined,
    undefined,
    check,
    async () => {},
  );
  try {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width: 360, height: 740 },
      });
      page.setDefaultTimeout(5000);
      const { url } = admin;
      for (const path of ["/live", "/ready"]) {
        expect((await page.request.get(url + path)).status()).toBe(200);
        expect(
          (
            await admin.app.inject({
              url: path,
              headers: { host: "other.test" },
            })
          ).statusCode,
        ).toBe(403);
      }
      await page.goto(url);
      const login = (data: object) =>
        page.request.post(url + "/session", { headers: { Origin: url }, data });
      expect((await login({ key: admin.key })).status()).toBe(401);
      expect((await login({ username: "outro", password })).status()).toBe(401);
      expect(
        (await login({ username, password, key: admin.key })).status(),
      ).toBe(401);
      expect(await page.getByLabel("Chave local").count()).toBe(0);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      for (const value of ["incorreta", password]) {
        await page.getByLabel("Usuário").fill(username);
        await page.getByLabel("Senha").fill(value);
        await page.getByRole("button", { name: "Entrar" }).click();
        if (value !== password)
          await page.getByText("Usuário ou senha inválidos.").waitFor();
      }
      await page.getByRole("heading", { name: "Dashboard" }).waitFor();
      await page.reload();
      await page.getByRole("heading", { name: "Dashboard" }).waitFor();
      expect(
        (
          await page.request.post(url + "/logout", { headers: { Origin: url } })
        ).status(),
      ).toBe(403);
      await page.getByRole("button", { name: "Sair" }).click();
      await page.getByLabel("Usuário").waitFor();
      expect((await page.request.get(url + "/projects")).status()).toBe(401);
    } finally {
      await browser.close();
    }
  } finally {
    await admin.app.close();
    await db.end();
  }
}, 30000);
