import { listPageCtas, savePageCta } from "../apps/admin/page-ctas.js";
import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { diagnostic } from "../apps/lab/diagnostic.js";
import { lab } from "../apps/lab/index.js";
import { prepareExample } from "../apps/lab/preview-example.js";
import {
  readProjectPolicies,
  saveProjectPolicies,
} from "../apps/admin/project-policies.js";
import { watchCheckoutFailure } from "./checkout-failure.js";
import { closeResources } from "./close-resources.js";

test("T4 • visão geral privada conta chegadas reais da cópia em 360px e exclui ensaio e 503", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const failure = watchCheckoutFailure();
  const cleanup: Array<() => Promise<unknown>> = [
    async () => failure.dispose(),
    () => db.end(),
  ];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    await prepareExample(db, local);
    const [original, copy] = local.urls;
    const admin = await startAdmin(
      db,
      () => diagnostic(db, local.id, copy),
      0,
      Date.now,
      local.testNotification,
      local.id,
    );
    cleanup.unshift(() => admin.app.close());
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    // A sessão administrativa fica isolada do navegador da visita.
    const operator = await browser.newContext();
    const url =
      admin.url +
      "/overview?days=7&project=" +
      local.project +
      "&domain=127.0.0.1";
    expect((await operator.request.get(url)).status()).toBe(401);
    const login = await operator.request.post(admin.url + "/session", {
      headers: { Origin: admin.url },
      data: { key: admin.key },
    });
    expect(login.status()).toBe(204);
    async function checkOverview(page: number, conversion: number) {
      const response = await operator.request.get(url);
      expect(response.status()).toBe(200);
      const data = await response.json();
      expect(data.arrivals).toEqual({ page, conversion });
      expect(data.sessionMetrics).toMatchObject({
        sessions: 1,
        eligible: null,
        mitigated: null,
        mitigationRate: null,
      });
    }
    const context = await browser.newContext({
      viewport: { width: 360, height: 740 },
    });
    context.setDefaultTimeout(5000);
    const page = await context.newPage();
    const events = async () =>
      (
        await db.query(
          `SELECT a.action,e.kind,e.status FROM execution_attempts a
      JOIN execution_events e USING(attempt_id) WHERE project_id=$1 ORDER BY a.recorded_at,e.ordinal`,
          [local.project],
        )
      ).rows;
    const accepted = ["runtime", "legacy"].map((s) =>
      page.waitForResponse(
        (r) =>
          r.url() === local.endpoint &&
          r.status() === 202 &&
          r.request().postDataJSON().source === s,
      ),
    );
    await page.goto(copy + "/vendas");
    await Promise.all(accepted);
    await local.drain();
    expect(page.url()).toBe(copy + "/vendas");
    expect(await events()).toEqual([]);
    await checkOverview(0, 0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const [popup] = await Promise.all([
      page.waitForEvent("popup"),
      page.getByRole("button", { name: "Testar CTA" }).click(),
    ]);
    await popup.waitForURL(original + "/checkout/premium");
    await popup.close();
    expect(await events()).toEqual([]);
    await checkOverview(0, 0);
    const redirects: string[] = [];
    page.on("response", (r) => {
      if (r.status() === 303) redirects.push(r.url());
    });
    await page.goto(copy + "/vendas");
    await page.waitForURL(original + "/vendas");
    expect(await page.locator("h1").innerText()).toBe("Página original");
    expect(await page.locator('a[href="/checkout"]').count()).toBe(1);
    expect(await page.content()).not.toContain("/ordinary/");
    await expect.poll(events).toEqual([
      { action: "page", kind: "navigation", status: null },
      { action: "page", kind: "redirect", status: 303 },
      { action: "page", kind: "destination", status: 200 },
    ]);
    await checkOverview(1, 0);
    const incidentUrls = [
      admin.url + "/projects/" + local.project + "/incidents?",
      admin.url + "/incidents?project=" + local.project + "&",
    ];
    for (const endpoint of incidentUrls) {
      for (const query of [
        "traffic=",
        "traffic=runtime",
        "traffic=paid&traffic=organic",
      ]) {
        expect((await operator.request.get(endpoint + query)).status()).toBe(
          400,
        );
      }
      for (const category of [
        "unknown",
        "unavailable",
        "paid",
        "organic",
        "referral",
      ]) {
        const res = await operator.request.get(
          endpoint + "traffic=" + category,
        );
        expect(res.status()).toBe(200);
        const result = await res.json();
        expect(result.items ?? result).toHaveLength(
          category === "unknown" ? 1 : 0,
        );
      }
    }
    const config = (await readProjectPolicies(db, local.project))!;
    await saveProjectPolicies(db, local.project, {
      revision: config.revision,
      policies: {
        ...config.policies,
        page: { ...config.policies.page, paused: true },
      },
    });
    for (const status of [503, 200]) {
      const ready = page.waitForResponse(copy + "/ordinary/prepare");
      await page.goto(copy + "/vendas");
      expect(await (await ready).json()).toContain("/checkout");
      const link = page.getByRole("link", { name: "Checkout de teste →" });
      expect(await link.getAttribute("href")).toBe("/checkout");
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect((await events()).filter((e) => e.kind === "click")).toHaveLength(
        status === 503 ? 0 : 1,
      );
      await checkOverview(1, 0);
      if (status === 503) failure.arm(original);
      const [target] = await Promise.all([
        page.waitForResponse(original + "/checkout/premium"),
        link.click(),
      ]);
      expect(target.status()).toBe(status);
      await page.waitForURL(original + "/checkout/premium");
      await expect
        .poll(async () => (await events()).slice(-3))
        .toEqual([
          { action: "conversion", kind: "click", status: null },
          { action: "conversion", kind: "redirect", status: 303 },
          { action: "conversion", kind: "destination", status },
        ]);
      await checkOverview(1, status === 200 ? 1 : 0);
    }
    const panel = await operator.newPage();
    await panel.setViewportSize({ width: 360, height: 740 });
    panel.setDefaultTimeout(5000);
    await panel.goto(admin.url);
    // Enter pode ser enviado antes de a navegação ser habilitada pelo Dashboard.
    await panel
      .locator("#overview-status")
      .filter({ hasText: "Visão geral atualizada." })
      .waitFor();
    await panel
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Meus projetos" })
      .press("Enter");
    const projects = panel.getByRole("region", { name: "Lista de projetos" });
    await projects.getByLabel("Buscar projetos").fill(local.project);
    await projects
      .getByRole("button")
      .filter({ hasText: local.project })
      .press("Enter");
    await panel
      .getByRole("tab", { name: "Incidentes", exact: true })
      .press("Enter");
    const list = panel.getByRole("region", { name: "Incidentes do projeto" });
    await list.getByLabel("Tráfego avaliado").selectOption("unknown");
    await list.getByRole("button", { name: "Ver incidentes" }).press("Enter");
    const [filtered] = await Promise.all([
      panel.waitForResponse((res) => {
        const u = new URL(res.url());
        return (
          u.pathname === "/incidents" &&
          u.searchParams.get("traffic") === "unknown" &&
          u.searchParams.get("project") === local.project
        );
      }),
      list.getByRole("button", { name: "Abrir na Central" }).press("Enter"),
    ]);
    expect((await filtered.json()).items).toHaveLength(1);
    const center = panel.getByRole("region", { name: "Central de incidentes" });
    const traffic = center.getByLabel("Tráfego avaliado");
    expect(await traffic.inputValue()).toBe("unknown");
    await expect.poll(() => center.getByRole("article").count()).toBe(1);
    expect(await center.getByRole("article").innerText()).toContain(
      "Sessões vinculadas · 1",
    );
    expect(
      await panel.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await center
      .getByRole("button", { name: "Abrir incidente" })
      .press("Enter");
    const sessions = panel.getByRole("region", {
      name: "Sessões do incidente",
    });
    expect(await sessions.innerText()).toContain("Sessões vinculadas · 1");
    expect(await sessions.innerText()).not.toContain("%");
    expect(
      await panel.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await panel
      .getByRole("button", { name: "Lista de incidentes" })
      .press("Enter");
    await center.getByRole("button", { name: "Limpar filtros" }).press("Enter");
    expect(await traffic.inputValue()).not.toBe("unknown");
    expect(redirects).toEqual(Array(3).fill(copy + "/ordinary/start"));

    // Hold the actual page navigation behind the project lock until its deadline.
    const current = (await readProjectPolicies(db, local.project))!;
    await saveProjectPolicies(db, local.project, {
      revision: current.revision,
      policies: {
        ...config.policies,
        page: { ...config.policies.page, destination: "/pagina/black-friday" },
      },
    });
    const pageId = (
      await db.query(
        "SELECT id FROM pages WHERE project_id=$1 AND path='/vendas'",
        [local.project],
      )
    ).rows[0].id;
    const offer = (await listPageCtas(db, local.project, pageId))!.find(
      (item) => item.source === "/checkout",
    )!;
    await savePageCta(db, local.project, pageId, {
      source: offer.source,
      name: offer.name,
      revision: offer.revision,
      destination: "/oferta/plano-anual",
    });
    const owner = await db.connect();
    const startUrl = copy + "/ordinary/start";
    try {
      await page.route(
        startUrl,
        async (route) => {
          await owner.query("BEGIN");
          await owner.query("SELECT FROM projects WHERE id=$1 FOR UPDATE", [
            local.project,
          ]);
          await route.continue();
        },
        { times: 1 },
      );
      const blocked = page.waitForResponse(startUrl);
      await page.goto(copy + "/vendas");
      await expect
        .poll(
          async () =>
            (
              await owner.query(
                "SELECT EXISTS(SELECT FROM pg_stat_activity WHERE pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS blocked",
              )
            ).rows[0].blocked,
        )
        .toBe(true);
      await owner.query("SELECT pg_sleep(1.05)");
      await owner.query("COMMIT");
      expect((await blocked).status()).toBe(204);
    } finally {
      await owner.query("ROLLBACK");
      owner.release();
    }
    expect(page.url()).toBe(copy + "/vendas");
    await page.getByRole("link", { name: "Checkout de teste →" }).click();
    await page.waitForURL(original + "/oferta/plano-anual");
    expect(await page.locator("body").innerText()).toBe(
      "Oferta de teste · /oferta/plano-anual",
    );
    await expect
      .poll(async () => (await events()).slice(-3))
      .toEqual([
        { action: "conversion", kind: "click", status: null },
        { action: "conversion", kind: "redirect", status: 303 },
        { action: "conversion", kind: "destination", status: 200 },
      ]);
    await checkOverview(1, 2);
    await page.goto(copy + "/vendas");
    await page.waitForURL(original + "/pagina/black-friday");
    expect(await page.locator("body").innerText()).toBe(
      "Página de teste · /pagina/black-friday",
    );
    await expect
      .poll(async () => (await events()).slice(-3))
      .toEqual([
        { action: "page", kind: "navigation", status: null },
        { action: "page", kind: "redirect", status: 303 },
        { action: "page", kind: "destination", status: 200 },
      ]);
    await checkOverview(2, 2);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
