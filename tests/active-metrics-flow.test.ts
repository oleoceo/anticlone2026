import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";
import { cleanupExpiredSessionLinks } from "../apps/public/session-links.js";
import { closeResources } from "./close-resources.js";

test("T5 • Dashboard em 360 px conta uma sessão ativa entre duas fontes sem inferir mitigação", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
    });
    page.setDefaultTimeout(5000);
    const copy = local.urls[1];
    const accepted = ["runtime", "legacy"].map((source) =>
      page.waitForResponse(
        (r) =>
          r.url() === local.endpoint &&
          r.request().method() === "POST" &&
          r.status() === 202 &&
          r.request().postDataJSON().source === source,
      ),
    );
    await Promise.all([page.goto(copy + "/vendas"), ...accepted]);
    await local.drain();
    const admin = await startAdmin(
      db,
      async () => ({ sources: [], incidents: [] }),
      0,
      Date.now,
      local.testNotification,
      local.id,
    );
    cleanup.unshift(() => admin.app.close());
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar" }).click();
    const overview = page.getByRole("region", { name: "Visão geral" });
    await overview.locator(".metrics").waitFor();
    await overview.getByLabel("Projeto do resumo").selectOption(local.project);
    const panel = overview.getByRole("region", { name: "Sessões em clones" });
    async function check(
      coverage: "complete" | "partial" | "unavailable",
      unlinkedEvidence: number,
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
      const unavailable = coverage === "unavailable";
      expect((await response.json()).sessionMetrics).toEqual({
        coverage,
        unlinkedEvidence,
        sessions: unavailable ? null : 1,
        eligible: null,
        mitigated: null,
        mitigationRate: null,
      });
      await panel
        .getByText("Evidências sem vínculo · " + unlinkedEvidence, {
          exact: true,
        })
        .waitFor();
      await panel
        .getByText("Taxa de mitigação indisponível", { exact: true })
        .waitFor();
      if (unavailable) {
        await panel
          .getByText("Sessões indisponíveis", { exact: true })
          .waitFor();
        expect(
          await panel.getByText("Sessões vinculadas", { exact: true }).count(),
        ).toBe(0);
      } else {
        const linked = panel
          .locator("dt")
          .filter({ hasText: /^Sessões vinculadas( |$)/ });
        expect(
          await linked.locator("xpath=following-sibling::dd[1]").innerText(),
        ).toMatch(/^1(?: \(parcial\))?$/);
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(0);
    }
    await check("complete", 0);
    // Simula uma evidência retida sem vínculo correspondente, mesmo com hash presente.
    const unmatched = await db.query(
      `UPDATE observations SET session_hash=repeat('0',64)
       WHERE installation_id=$1 AND source='legacy' AND session_hash IS NOT NULL`,
      [local.id],
    );
    expect(unmatched.rowCount).toBe(1);
    await check("partial", 1);
    const expired = await db.query(
      `UPDATE active_session_links SET expires_at=statement_timestamp() - interval '1 second'
       WHERE project_id=$1 AND installation_id=$2 AND origin=$3`,
      [local.project, local.id, copy],
    );
    expect(expired.rowCount).toBe(1);
    await check("unavailable", 2);
    await cleanupExpiredSessionLinks(db);
    const retained = await db.query(
      `SELECT count(*)::int AS observations,
              count(*) FILTER (WHERE session_hash IS NOT NULL)::int AS linked_hashes
         FROM observations WHERE installation_id=$1`,
      [local.id],
    );
    expect(retained.rows[0]).toEqual({ observations: 2, linked_hashes: 1 });
    const hashes = await db.query<{
      source: string;
      session_hash: string | null;
    }>(
      `SELECT source,session_hash FROM observations
       WHERE installation_id=$1 ORDER BY source`,
      [local.id],
    );
    expect(hashes.rows).toEqual([
      { source: "legacy", session_hash: "0".repeat(64) },
      { source: "runtime", session_hash: null },
    ]);
    await check("unavailable", 2);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
