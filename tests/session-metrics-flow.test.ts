import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";
import { parseObservation } from "../packages/contracts/index.js";
import { closeResources } from "./close-resources.js";

test("T5 • evidências v1 sem vínculo de sessão no Dashboard em 360 e 520 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const other = crypto.randomUUID();
    const installation = crypto.randomUUID();
    const domain = crypto.randomUUID() + ".test";
    await db.query(
      "INSERT INTO projects(id,original_origin,name) VALUES ($1,$2,'Outro projeto T5')",
      [other, local.urls[1]],
    );
    await db.query("INSERT INTO installations(id,project_id) VALUES ($1,$2)", [
      installation,
      other,
    ]);

    async function incident(
      project: string,
      installationId: string,
      hostname: string,
    ) {
      const id = crypto.randomUUID();
      await db.query(
        `INSERT INTO incidents(id,project_id,hostname,opened_at)
         VALUES ($1,$2,$3,'2025-02-27 12:00:00Z')`,
        [id, project, hostname],
      );
      return async (source: "runtime" | "legacy", receivedAt: string) => {
        const observation = parseObservation({
          schemaVersion: 1,
          eventId: crypto.randomUUID(),
          installationId,
          source,
          artifactVersion: "1.1.0",
          context: "https",
          origin: "https://" + hostname,
          observedAt: "2025-02-28T23:59:59.000Z",
        });
        await db.query(
          `WITH retained AS (
             INSERT INTO observations(installation_id,source,event_id,payload,received_at)
             VALUES ($1,$2,$3,$4,$5)
             RETURNING installation_id,source,event_id
           )
           INSERT INTO incident_evidence(project_id,incident_id,installation_id,source,event_id)
           SELECT $6,$7,retained.* FROM retained`,
          [
            installationId,
            source,
            observation.eventId,
            observation,
            receivedAt,
            project,
            id,
          ],
        );
      };
    }
    // A abertura e o horário informado pelo navegador estão fora do dia consultado.
    const primary = await incident(local.project, local.id, domain);
    await primary("runtime", "2025-03-01T00:00:00.000Z");
    await primary("legacy", "2025-03-01T23:59:59.999Z");
    await primary("runtime", "2025-03-02T00:00:00.000Z");
    const subdomain = await incident(local.project, local.id, "loja." + domain);
    await subdomain("legacy", "2025-03-01T12:00:00.000Z");
    const outside = await incident(other, installation, domain);
    await outside("runtime", "2025-03-01T12:00:00.000Z");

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
    for (const viewport of [
      { width: 360, height: 740 },
      { width: 520, height: 296 },
    ]) {
      const page = await browser.newPage({
        viewport,
        timezoneId: "America/Sao_Paulo",
      });
      page.setDefaultTimeout(5000);
      await page.goto(admin.url);
      await page.getByLabel("Chave local").fill(admin.key);
      await page.getByRole("button", { name: "Entrar" }).click();
      const overview = page.getByRole("region", { name: "Visão geral" });
      await overview.locator(".metrics").waitFor();
      const sessions = overview.getByRole("region", {
        name: "Sessões em clones",
      });
      const project = overview.getByLabel("Projeto do resumo");
      const host = overview.getByLabel("Domínio do incidente");
      await overview.getByLabel("Período de abertura").selectOption("custom");

      async function check(
        day: string,
        count: number,
        filters: Record<string, string>,
      ) {
        await overview.getByLabel("Início UTC").fill(day);
        await overview.getByLabel("Fim UTC").fill(day);
        const [response] = await Promise.all([
          page.waitForResponse((res) => {
            const url = new URL(res.url());
            return (
              url.origin === admin.url &&
              url.pathname === "/overview" &&
              res.request().method() === "GET"
            );
          }),
          overview
            .getByRole("button", { name: "Atualizar visão geral" })
            .press("Enter"),
        ]);
        expect(response.status()).toBe(200);
        expect([...new URL(response.url()).searchParams].sort()).toEqual(
          Object.entries({ from: day, to: day, ...filters }).sort(),
        );
        const data = await response.json();
        expect(data.opened).toBe(0);
        expect(data.sessionMetrics).toEqual({
          coverage: "unavailable",
          unlinkedEvidence: count,
          sessions: null,
          eligible: null,
          mitigated: null,
          mitigationRate: null,
        });
        await sessions
          .getByText("Evidências sem vínculo · " + count, { exact: true })
          .waitFor();
        await sessions
          .getByText("Sessões indisponíveis", { exact: true })
          .waitFor();
        await sessions
          .getByText("Taxa de mitigação indisponível", { exact: true })
          .waitFor();
        expect(
          await page.evaluate(
            () =>
              Math.max(
                document.body.scrollWidth,
                document.documentElement.scrollWidth,
              ) - document.documentElement.clientWidth,
          ),
        ).toBeLessThanOrEqual(0);
      }
      const day = "2025-03-01";
      await host.fill(domain);
      await check(day, 3, { domain });
      await project.selectOption(local.project);
      await check(day, 2, { project: local.project, domain });
      await host.clear();
      await check(day, 3, { project: local.project });
      await host.fill(domain);
      await check("2025-03-02", 1, { project: local.project, domain });
      await check("2025-03-03", 0, { project: local.project, domain });
      await page.close();
    }
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
