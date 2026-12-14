import { watchCheckoutFailure } from "./checkout-failure.js";
import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { lab } from "../apps/lab/index.js";
import { prepareExample } from "../apps/lab/preview-example.js";
import { overview } from "../apps/admin/overview.js";
import { listIncidents } from "../apps/admin/incidents.js";
import { closeResources } from "./close-resources.js";

test("T5 • seleção, resposta 303 e chegada no navegador não comprovam mitigação", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const failure = watchCheckoutFailure();
    cleanup.unshift(async () => failure.dispose());
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    await prepareExample(db, local);
    const [original, copy] = local.urls;
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const context = await browser.newContext({
      viewport: { width: 360, height: 740 },
    });
    context.setDefaultTimeout(5000);
    const page = await context.newPage();
    const navigations: string[] = [];
    context.on("request", (r) => {
      if (r.isNavigationRequest()) navigations.push(r.url());
    });
    const accepted = ["runtime", "legacy"].map((source) =>
      page.waitForResponse(
        (r) =>
          r.url() === local.endpoint &&
          r.status() === 202 &&
          r.request().postDataJSON().source === source,
      ),
    );
    await page.goto(copy + "/vendas");
    const [runtime, legacy] = await Promise.all(accepted);
    await local.drain();
    const { sessionId } = runtime.request().postDataJSON();
    expect(typeof sessionId).toBe("string");
    expect(legacy.request().postDataJSON().sessionId === sessionId).toBe(true);
    const incidents = await listIncidents(db, local.project);
    expect(incidents).toHaveLength(1);
    const result = await local.evaluate({
      incidentId: incidents![0].id,
      sessionId,
      path: "/vendas",
      source: "/checkout",
      signals: [],
      withinPageDeadline: true,
    });
    for (const action of ["page", "conversion"] as const)
      expect(result?.[action]).toMatchObject({
        eligible: true,
        selection: { selected: true, percentage: 100 },
        execution: "unconfirmed",
      });
    const check = async () => {
      expect(
        (await overview(db, local.project, 7))?.sessionMetrics,
      ).toMatchObject({
        sessions: 1,
        eligible: null,
        mitigated: null,
        mitigationRate: null,
      });
      expect(page.url()).toBe(copy + "/vendas");
      expect(local.messages).toHaveLength(1);
    };
    await check();
    expect(navigations).toEqual([copy + "/vendas"]);
    expect(context.pages()).toHaveLength(1);
    const target = original + "/checkout/premium";
    const button = page.getByRole("button", { name: "Testar CTA" });
    // Read the actual server decision but interrupt the response before the browser follows it.
    const url = copy + "/visit-test";
    let response: { status: number; location: string } | undefined;
    await context.route(
      url,
      async (route) => {
        const answer = await route.fetch({ maxRedirects: 0 });
        response = {
          status: answer.status(),
          location: answer.headers().location,
        };
        await answer.dispose();
        await route.abort("failed");
      },
      { times: 1 },
    );
    const [failed] = await Promise.all([
      page.waitForEvent("popup"),
      context.waitForEvent("requestfailed", (r) => r.url() === url),
      button.press("Enter"),
    ]);
    expect(response).toEqual({ status: 303, location: target });
    expect(navigations).toEqual([copy + "/vendas", url]);
    await failed.close();
    await check();
    failure.arm(original);
    const [unavailable, rejected] = await Promise.all([
      page.waitForEvent("popup"),
      context.waitForEvent(
        "response",
        (r) => r.url() === target && r.request().isNavigationRequest(),
      ),
      button.press("Enter"),
    ]);
    expect(rejected.status()).toBe(503);
    const previous = rejected.request().redirectedFrom();
    expect(previous?.url()).toBe(url);
    expect(previous?.method()).toBe("POST");
    const redirectResponse = await previous?.response();
    expect(redirectResponse?.status()).toBe(303);
    expect(redirectResponse?.headers().location).toBe(target);
    expect(redirectResponse?.headers()["referrer-policy"]).toBe("no-referrer");
    expect(rejected.request().headers().referer).toBeUndefined();
    await unavailable.waitForLoadState();
    expect(unavailable.url()).toBe(target);
    expect(await unavailable.locator("body").innerText()).toBe(
      "Checkout indisponível",
    );
    await unavailable.close();
    await check();
    const [arrived, delivered] = await Promise.all([
      page.waitForEvent("popup"),
      context.waitForEvent(
        "response",
        (r) => r.url() === target && r.request().isNavigationRequest(),
      ),
      button.press("Enter"),
    ]);
    expect(delivered.status()).toBe(200);
    expect(
      (await delivered.request().redirectedFrom()?.response())?.status(),
    ).toBe(303);
    await arrived.waitForURL(target);
    expect(await arrived.locator("body").innerText()).toBe(
      "Checkout de teste · Plano Premium",
    );
    await arrived.close();
    await check();
    expect(navigations).toEqual([
      copy + "/vendas",
      copy + "/visit-test",
      copy + "/visit-test",
      target,
      url,
      target,
    ]);
  } finally {
    await closeResources(cleanup);
  }
}, 25000);
