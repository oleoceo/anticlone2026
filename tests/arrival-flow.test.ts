import { randomBytes } from "node:crypto";
import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";
import { prepareExample } from "../apps/lab/preview-example.js";
import { closeResources } from "./close-resources.js";

test("T4 • Dashboard em 360 px conta chegadas 200 por ação e ignora destinos 503", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    await prepareExample(db, local);
    const admin = await startAdmin(
      db,
      async () => ({ sources: [], incidents: [] }),
      0,
      Date.now,
      local.testNotification,
      local.id,
    );
    cleanup.unshift(() => admin.app.close());
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
    });
    page.setDefaultTimeout(5000);
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar" }).click();
    const overview = page.getByRole("region", { name: "Visão geral" });
    await overview.locator(".metrics").waitFor();
    await overview.getByLabel("Projeto do resumo").selectOption(local.project);
    const arrivals = overview.getByRole("region", {
      name: "Chegadas confirmadas",
    });

    const lookupHash = randomBytes(32).toString("hex");
    const sessionHash = randomBytes(32).toString("hex");
    const estimate = overview.getByRole("region", {
      name: "Estimativa comercial",
    });
    async function check(
      expected: { page: number; conversion: number },
      cents: string | null = null,
    ) {
      const [response] = await Promise.all([
        page.waitForResponse((r) => {
          const url = new URL(r.url());
          return (
            url.origin === admin.url &&
            url.pathname === "/overview" &&
            url.searchParams.get("project") === local.project &&
            r.request().method() === "GET"
          );
        }),
        overview
          .getByRole("button", { name: "Atualizar visão geral" })
          .press("Enter"),
      ]);
      expect(response.status()).toBe(200);
      expect(await response.headerValue("cache-control")).toBe("no-store");
      const data = await response.json();
      const json = JSON.stringify(data);
      expect(json.includes(sessionHash) || json.includes(lookupHash)).toBe(
        false,
      );
      expect(
        /"(?:session_?id|session_?hash|lookup_?hash)"\s*:/i.test(json),
      ).toBe(false);
      expect(data.arrivals).toEqual(expected);
      expect(data.estimate).toMatchObject({
        arrivals: expected.conversion,
        revenueCents: cents,
      });
      expect(data).not.toHaveProperty("groups");
      expect(data.sessionMetrics).toMatchObject({
        eligible: null,
        mitigated: null,
        mitigationRate: null,
      });
      await arrivals
        .getByText("Página · " + expected.page, { exact: true })
        .waitFor();
      await arrivals
        .getByText("Conversão (CTA) · " + expected.conversion, { exact: true })
        .waitFor();
      expect(await arrivals.innerText()).not.toMatch(/taxa|%/i);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(0);
    }

    await check({ page: 0, conversion: 0 });
    await db.query(
      `INSERT INTO active_session_links(project_id,installation_id,origin,lookup_hash,session_hash,expires_at)
       VALUES ($1,$2,$3,$4,$5,now()+interval '24 hours')`,
      [local.project, local.id, local.urls[1], lookupHash, sessionHash],
    );
    // Uma única sessão, com tentativas independentes e o mesmo 303 antes de cada destino.
    async function record(status: 200 | 503) {
      const result = await db.query(
        `WITH attempts AS (
           INSERT INTO execution_attempts
             (attempt_id,project_id,installation_id,origin,session_hash,page_id,path,original,
              action,category,cta,destination,page_revision,cta_revision,policy_revision,
              percentage_revision,eligible,selected,percentage,evaluated_at,expires_at)
           SELECT gen_random_uuid(),p.id,s.installation_id,s.origin,s.session_hash,g.id,g.path,p.original_origin,
                  f.action,'paid',f.cta,coalesce(h.destination,'/vendas'),g.revision,h.revision,
                  p.policy_revision,p.percentage_revision,true,true,100,now(),s.expires_at
           FROM projects p
           JOIN pages g ON g.project_id=p.id AND g.path='/'
           JOIN active_session_links s ON s.project_id=p.id AND s.installation_id=$2
           CROSS JOIN (VALUES ('page',NULL),('conversion','/checkout'),('page',NULL)) f(action,cta)
           LEFT JOIN page_ctas c ON c.page_id=g.id AND c.source=f.cta
           LEFT JOIN cta_history h ON h.cta_id=c.id
           WHERE p.id=$1
           RETURNING attempt_id,action
         )
         INSERT INTO execution_events(attempt_id,ordinal,kind,occurred_at,status)
         SELECT a.attempt_id,e.ordinal,e.kind,now(),e.status
         FROM attempts a CROSS JOIN LATERAL (VALUES
           (1,CASE WHEN a.action='page' THEN 'navigation' ELSE 'click' END,NULL::integer),
           (2,'redirect',303),(3,'destination',$3::integer)
         ) e(ordinal,kind,status)`,
        [local.project, local.id, status],
      );
      expect(result.rowCount).toBe(9);
    }
    const actions = overview.getByRole("region", { name: "Sessões por ação" });
    await actions.getByText("Sem avaliações vigentes no período.").waitFor();
    const table = actions.getByRole("table", { name: "Etapas por ação" });
    const counts = (label: string) =>
      table
        .getByRole("row", { name: new RegExp(label) })
        .getByRole("cell")
        .allTextContents();
    await record(503);
    await check({ page: 0, conversion: 0 });
    await table.waitFor();
    for (const stage of [
      "Avaliadas",
      "Elegíveis",
      "Selecionadas",
      "Com tentativa",
      "Com redirecionamento",
    ])
      expect(await counts(stage)).toEqual(["1", "1"]);
    expect(await counts("Com chegada")).toEqual(["0", "0"]);
    await record(200);
    await check({ page: 2, conversion: 1 });
    expect(await counts("Com chegada")).toEqual(["1", "1"]);
    expect(await counts("Avaliadas")).toEqual(["1", "1"]);
    await estimate
      .getByText("Estimativa indisponível por cadastro incompleto.")
      .waitFor();
    await db.query(
      "UPDATE projects SET ticket_cents=9700,conversion_bps=500 WHERE id=$1",
      [local.project],
    );
    await check({ page: 2, conversion: 1 }, "485");
    await estimate.getByText("R$ 4,85", { exact: true }).waitFor();
    expect(await estimate.innerText()).toContain("1 × 5,00% × R$ 97,00");
    await estimate.locator("summary").press("Enter");
    await estimate.getByText("Pago", { exact: true }).waitFor();
    expect(await estimate.locator("dd").innerText()).toContain(
      "1 de 1 no cálculo · R$ 4,85",
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await db.query("UPDATE projects SET conversion_bps=0 WHERE id=$1", [
      local.project,
    ]);
    await check({ page: 2, conversion: 1 }, "0");
    await estimate.getByText("R$ 0,00", { exact: true }).waitFor();
    // Stress the table layout only, after all assertions on actual counts.
    await table.evaluate((element) => {
      element.style.fontSize = "200%";
      for (const cell of element.querySelectorAll("td"))
        cell.textContent = "123456";
    });
    expect(
      await table.evaluate((element) => {
        const range = document.createRange();
        return [...element.querySelectorAll("td")].every((cell) => {
          range.selectNodeContents(cell);
          return range.getClientRects().length === 1;
        });
      }),
    ).toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
