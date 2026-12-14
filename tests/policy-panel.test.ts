import { chromium, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";

test("T5 • avaliação privada por ocorrência e código da cópia em 360 px", async () => {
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
      local,
    );
    cleanup.unshift(() => admin.app.close());
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
      timezoneId: "America/Sao_Paulo",
    });
    page.setDefaultTimeout(5000);
    const url = `${admin.url}/lab/policy-evaluation`;
    async function enter(target: Locator) {
      await target.waitFor();
      await expect.poll(() => target.isEnabled()).toBe(true);
      await target.press("Enter");
    }
    const headers = { Origin: admin.url };
    expect((await page.request.post(url, { headers })).status()).toBe(401);
    await page.goto(local.urls[0] + "/vendas");
    expect(await page.locator("#session-code").count()).toBe(0);
    const accepted = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        r.status() === 202 &&
        JSON.parse(r.request().postData()!).origin === local.urls[1],
    );
    await page.goto(local.urls[1] + "/vendas");
    await accepted;
    await local.drain();
    const stored = () =>
      page.evaluate(
        (key) => localStorage.getItem(key),
        "anticlone.session.v1." + local.id,
      );
    const before = await stored();
    await page.clock.setFixedTime(new Date(Date.now() + 120000));

    await enter(page.getByRole("button", { name: "Mostrar código da sessão" }));
    const sessionId = await page
      .getByLabel("Código da sessão de teste")
      .inputValue();
    expect(sessionId).toHaveLength(36);
    expect((await stored()) === before).toBe(true);
    await page.evaluate(() =>
      window.dispatchEvent(new StorageEvent("storage", { key: "other" })),
    );
    expect(await page.locator("#session-code input").isVisible()).toBe(true);
    await enter(page.getByRole("button", { name: "Ocultar código" }));
    expect(await page.locator("#session-code input").inputValue()).toBe("");

    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await enter(page.getByRole("button", { name: "Entrar" }));
    async function openProject() {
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
    }
    await openProject();
    const panel = page.getByRole("region", {
      name: "Avaliação local de políticas",
      exact: true,
    });
    await panel.waitFor();
    const data = {
      projectId: local.project,
      sessionId,
      path: "/vendas",
      source: "/checkout",
      traffic: "paid",
      withinPageDeadline: true,
    };
    expect((await page.request.post(url, { headers, data })).status()).toBe(
      403,
    );
    const { csrf } = await (
      await page.request.get(admin.url + "/report")
    ).json();
    const post = (body: object, query = "") =>
      page.request.post(url + query, {
        headers: { ...headers, "X-CSRF-Token": csrf },
        data: body,
      });
    expect(
      (await post({ ...data, projectId: crypto.randomUUID() })).status(),
    ).toBe(404);
    expect((await post({ ...data, source: "/other" })).status()).toBe(400);
    expect((await post({ ...data, extra: true })).status()).toBe(400);
    expect((await post(data, "?x=1")).status()).toBe(400);
    const code = panel.getByLabel("Código da sessão de teste");
    await code.fill(sessionId);
    await panel.getByLabel("Rota da cópia").selectOption("/vendas");
    await panel.getByLabel("Tráfego de teste").selectOption("paid");
    const submit = panel.getByRole("button", { name: "Avaliar políticas" });
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.url() === url),
      enter(submit),
    ]);
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"]).toBe("no-store");
    expect(await res.text()).not.toContain(sessionId);
    await panel.getByRole("heading", { name: "Conversão (CTA)" }).waitFor();
    expect(await panel.getByText("Política desabilitada").count()).toBe(2);
    await expect
      .poll(() =>
        panel
          .getByRole("status")
          .evaluate((el) => el === document.activeElement),
      )
      .toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await page.evaluate(() => {
      const other = new BroadcastChannel("anticlone-admin");
      other.postMessage("policy-inputs-changed");
      other.close();
    });
    await panel.locator("article").first().waitFor({ state: "detached" });
    await code.fill(crypto.randomUUID());
    expect(await panel.locator("article").count()).toBe(0);
    await enter(submit);
    await panel.getByText(/Avaliação indisponível/).waitFor();
    expect(await panel.locator("article").count()).toBe(0);
  } finally {
    await closeResources(cleanup);
  }
});
