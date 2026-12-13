import { chromium } from "@playwright/test";
import { expect, test } from "vitest";
import { Pool } from "pg";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";
import { createApp } from "../apps/public/app.js";

test("T4 • recibo SMTP privado, isolamento, falha e limite", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const local = await lab(db);
  let closed = false;
  const { app, key, url } = await startAdmin(
    db,
    async () => ({ sources: [], incidents: [] }),
    0,
    Date.now,
    local.testNotification,
  );
  const api = await createApp(db);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 360, height: 760 },
    });
    page.setDefaultTimeout(4500);
    const path = "/lab/notifications/test";
    const headers = { Origin: url };
    const request = page.request;
    expect((await api.inject({ url: path, method: "POST" })).statusCode).toBe(
      404,
    );
    expect((await request.post(url + path, { headers })).status()).toBe(401);
    await page.goto(url);
    await page.getByLabel("Chave local").fill(key);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.getByRole("button", { name: "Configurações" }).click();
    const panel = page.getByRole("region", { name: "Notificações locais" });
    expect(await panel.innerText()).toContain("owner@example.test");
    expect((await request.post(url + path, { headers })).status()).toBe(403);
    const csrf = (await (await request.get(url + "/report")).json()).csrf;
    const auth = { ...headers, "X-CSRF-Token": csrf };
    expect(
      (
        await request.post(url + path, {
          headers: auth,
          data: { to: "other@example.test" },
        })
      ).status(),
    ).toBe(400);
    const send = panel.getByRole("button", { name: "Enviar teste" });
    await send.click();
    await panel.locator("time").filter({ hasText: "UTC" }).waitFor();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const concurrent = await Promise.all([
      local.testNotification(),
      local.testNotification(),
    ]);
    for (const result of concurrent)
      expect(Date.parse(result.receivedAt)).toBeGreaterThan(0);
    expect(local.messages).toHaveLength(0);
    expect(await local.drain()).toBe(false);
    expect(await (await fetch(local.urls[0] + "/stats")).json()).toMatchObject({
      incidents: 0,
      emails: 0,
    });
    expect(
      (
        await db.query("SELECT id FROM outbox WHERE installation_id=$1", [
          local.id,
        ])
      ).rows,
    ).toEqual([]);
    await local.close();
    closed = true;
    await send.click();
    await page.getByText(/coletor SMTP local não confirmou/).waitFor();
    expect(await panel.locator("time").count()).toBe(0);
    expect((await request.post(url + path, { headers: auth })).status()).toBe(
      429,
    );
  } finally {
    await browser.close();
    await api.close();
    await app.close();
    if (!closed) await local.close();
    await db.end();
  }
}, 20000);
