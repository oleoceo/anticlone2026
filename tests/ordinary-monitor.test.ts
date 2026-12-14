import { chromium, type Page } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { listAlerts } from "../apps/admin/alerts.js";
import { listIncidents } from "../apps/admin/incidents.js";
import { readProjectPolicies } from "../apps/admin/project-policies.js";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";

test("T5 • monitoramento preserva navegação na cópia e mantém um incidente e um alerta entre abas e recarga", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const {
      project,
      urls: [, copy],
    } = local;
    const off = { enabled: false, paused: false, destination: null };
    expect(await readProjectPolicies(db, project)).toMatchObject({
      policies: { page: off, conversion: off },
      history: [],
    });
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const context = await browser.newContext({
      viewport: { width: 360, height: 740 },
    });
    context.setDefaultTimeout(5000);
    const documents: string[] = [];
    context.on("request", (request) => {
      if (request.isNavigationRequest()) documents.push(request.url());
    });
    const expected: string[] = [];
    let visits = 0;
    async function visit(page: Page, path: string, reload = false) {
      const url = copy + path;
      expected.push(url);
      const accepted = ["runtime", "legacy"].map((source) =>
        page.waitForResponse(
          (r) =>
            r.url() === local.endpoint &&
            r.request().method() === "POST" &&
            r.status() === 202 &&
            r.request().postDataJSON().source === source,
        ),
      );
      await Promise.all([reload ? page.reload() : page.goto(url), ...accepted]);
      await local.drain();
      visits++;
      expect(page.url()).toBe(url);
      expect(await page.locator("h1").innerText()).toBe("Cópia controlada");
    }
    const first = await context.newPage();
    await visit(first, "/");
    const initial = await listIncidents(db, project);
    expect(initial).toHaveLength(1);
    const incidentId = initial![0].id;
    expect(local.messages).toHaveLength(1);
    await visit(first, "/", true);
    const sibling = await context.newPage();
    const offers = [
      ["Checkout de teste →", "/checkout", "Checkout de teste"],
      ["Plano Básico", "/checkout/basico", "Checkout de teste · Plano Básico"],
      [
        "Plano Premium",
        "/checkout/premium",
        "Checkout de teste · Plano Premium",
      ],
    ] as const;
    for (const [page, path] of [
      [sibling, "/vendas"],
      [first, "/"],
    ] as const) {
      for (const [name, source, body] of offers) {
        await visit(page, path);
        const link = page.getByRole("link", { name, exact: true });
        expect(await link.getAttribute("href")).toBe(source);
        expected.push(copy + source);
        await link.click();
        await page.waitForURL(copy + source);
        expect(await page.locator("body").innerText()).toBe(body);
      }
    }
    expect(documents).toEqual(expected);
    expect(context.pages()).toHaveLength(2);
    expect(await listIncidents(db, project)).toMatchObject([
      {
        id: incidentId,
        runtime: visits,
        legacy: visits,
        closedAt: null,
        delivery: "Entregue localmente",
      },
    ]);
    expect(await listAlerts(db, project)).toMatchObject([
      { incidentId, delivery: "Entregue localmente" },
    ]);
    expect(local.messages).toHaveLength(1);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
