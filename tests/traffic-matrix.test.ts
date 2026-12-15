import { chromium, errors } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { listAlerts } from "../apps/admin/alerts.js";
import { listIncidents } from "../apps/admin/incidents.js";
import {
  readProjectPercentages,
  saveProjectPercentages,
} from "../apps/admin/project-percentages.js";
import { lab } from "../apps/lab/index.js";
import { prepareExample } from "../apps/lab/preview-example.js";
import { closeResources } from "./close-resources.js";

test("T5 • visita explícita distingue página e CTA nas quatro categorias sintéticas da mesma sessão", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    await prepareExample(db, local);
    const {
      project,
      urls: [original, copy],
    } = local;
    const saved = await readProjectPercentages(db, project);
    await saveProjectPercentages(db, project, {
      revision: saved!.revision,
      percentages: {
        page: { paid: 100, organic: 0, referral: 100, unknown: 0 },
        conversion: { paid: 0, organic: 100, referral: 0, unknown: 100 },
      },
    });
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const context = await browser.newContext({
      viewport: { width: 360, height: 740 },
    });
    context.setDefaultTimeout(5000);
    const page = await context.newPage();
    const accepted = ["runtime", "legacy"].map(async (source) => {
      let lastStatus: number | undefined;
      try {
        return await page.waitForResponse((response) => {
          const request = response.request();
          if (response.url() !== local.endpoint || request.method() !== "POST")
            return false;
          try {
            if (request.postDataJSON()?.source !== source) return false;
          } catch {
            throw new Error("T5 • corpo inválido na ingestão local.");
          }
          lastStatus = response.status();
          return lastStatus === 202;
        });
      } catch (error) {
        if (!(error instanceof errors.TimeoutError)) throw error;
        const detail =
          lastStatus === undefined
            ? "sem resposta"
            : `último HTTP ${lastStatus}`;
        throw new Error(`T5 • ${source} sem HTTP 202 no prazo (${detail}).`);
      }
    });
    const [, runtime, legacy] = await Promise.all([
      page.goto(copy + "/"),
      ...accepted,
    ]);
    const sessionId = runtime.request().postDataJSON().sessionId;
    expect(typeof sessionId === "string" && sessionId.length === 36).toBe(true);
    expect(legacy.request().postDataJSON().sessionId === sessionId).toBe(true);
    await local.drain();
    const panel = page.getByRole("region", { name: "Visita de teste" });
    await panel.getByLabel("Oferta sintética").selectOption("/checkout");
    const visit = copy + "/visit-test";
    for (const [traffic, allowed] of [
      ["paid", "page"],
      ["organic", "conversion"],
      ["referral", "page"],
      ["unknown", "conversion"],
    ] as const) {
      await panel.getByLabel("Tráfego sintético").selectOption(traffic);
      for (const [action, name, path] of [
        ["page", "Testar página", "/vendas?mode=manual"],
        ["conversion", "Testar CTA", "/checkout/premium"],
      ] as const) {
        const [popup, request] = await Promise.all([
          page.waitForEvent("popup"),
          context.waitForEvent(
            "request",
            (r) => r.url() === visit && r.method() === "POST",
          ),
          panel.getByRole("button", { name, exact: true }).click(),
        ]);
        try {
          const form = new URLSearchParams(request.postData()!);
          expect(form.get("sessionId") === sessionId).toBe(true);
          expect(form.get("traffic")).toBe(traffic);
          expect(form.get("action")).toBe(action);
          const expected = action === allowed ? original + path : visit;
          await popup.waitForURL(expected);
          expect(popup.url()).toBe(expected);
          const body = await popup.locator("body").innerText();
          if (action !== allowed) {
            expect(body).toContain("O percentual deste tráfego é 0%");
          } else if (action === "page") {
            expect(body).toContain("Página original");
            expect(body).toContain("Rota sintética · /vendas");
          } else {
            expect(body).toBe("Checkout de teste · Plano Premium");
          }
        } finally {
          await popup.close();
        }
        expect(page.url()).toBe(copy + "/");
      }
    }
    await local.drain();
    const incidents = await listIncidents(db, project);
    expect(incidents).toHaveLength(1);
    expect(incidents![0]).toMatchObject({
      runtime: 1,
      legacy: 1,
      closedAt: null,
      delivery: "Entregue localmente",
    });
    expect(await listAlerts(db, project)).toMatchObject([
      { incidentId: incidents![0].id, delivery: "Entregue localmente" },
    ]);
    expect(local.messages).toHaveLength(1);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
