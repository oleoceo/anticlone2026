import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • histórico global privado separa projetos sem tentativa em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const other = crypto.randomUUID();
    const queued = crypto.randomUUID();
    const paused = crypto.randomUUID();
    const firstHost = queued + ".test";
    const secondHost = paused + ".test";
    await db.query(
      "INSERT INTO projects(id, original_origin, name) VALUES ($1, $2, 'Projeto pausado T4')",
      [other, local.urls[1]],
    );
    await db.query(
      `INSERT INTO incidents(id, project_id, hostname)
       VALUES ($1,$2,$3), ($4,$5,$6)`,
      [queued, local.project, firstHost, paused, other, secondHost],
    );
    // Pausar depois de enfileirar mantém o alerta inicial sem tentativa.
    await db.query(
      "INSERT INTO outbox(incident_id, type) VALUES ($1,'initial'), ($2,'initial')",
      [queued, paused],
    );
    await db.query("UPDATE projects SET alerts_paused=true WHERE id=$1", [
      other,
    ]);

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
    const endpoint = admin.url + "/notifications";
    expect((await page.request.get(endpoint)).status()).toBe(401);
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("button", { name: "Configurações" })
      .click();
    const history = page.getByRole("region", {
      name: "Histórico global de notificações",
    });
    const project = history.getByLabel("Projeto das notificações");
    const status = history.getByLabel("Situação da entrega");
    const cards = history.getByRole("article");
    async function query(button: string, params: Record<string, string>) {
      const [response] = await Promise.all([
        page.waitForResponse((res) => {
          const url = new URL(res.url());
          return (
            url.origin === admin.url &&
            url.pathname === "/notifications" &&
            res.request().method() === "GET"
          );
        }),
        history.getByRole("button", { name: button, exact: true }).click(),
      ]);
      expect(response.status()).toBe(200);
      expect([...new URL(response.url()).searchParams].sort()).toEqual(
        Object.entries(params).sort(),
      );
      return (await response.json()).items;
    }
    async function checkWidth() {
      const overflow = await page.evaluate(
        () =>
          Math.max(
            document.documentElement.scrollWidth,
            document.body.scrollWidth,
          ) - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    }
    await query("Ver histórico global", {});
    await project.waitFor();
    for (const invalid of [
      "project=no",
      "status=no",
      "status=queued&status=paused",
      "extra=1",
      "cursor=bad",
      "cursor=2026-02-30T00:00:00.000000Z%7C" + queued,
    ]) {
      expect((await page.request.get(endpoint + "?" + invalid)).status()).toBe(
        400,
      );
    }
    await checkWidth();

    const fixtures = [
      {
        projectId: local.project,
        incidentId: queued,
        hostname: firstHost,
        delivery: "Na fila",
        filter: "queued",
      },
      {
        projectId: other,
        incidentId: paused,
        hostname: secondHost,
        delivery: "Fila pausada",
        filter: "paused",
      },
    ];
    for (const { filter, ...item } of fixtures) {
      await project.selectOption(item.projectId);
      await status.selectOption(filter);
      const rows = await query("Aplicar filtros", {
        project: item.projectId,
        status: filter,
      });
      expect(rows).toMatchObject([
        {
          ...item,
          archived: false,
          attemptedAt: null,
          sentAt: null,
          recipient: null,
          failure: null,
        },
      ]);
      const card = cards.filter({ hasText: item.hostname });
      await card.waitFor();
      expect(await cards.count()).toBe(1);
      const text = await card.innerText();
      expect(text).toContain(item.delivery);
      expect(text).not.toContain("@");
      expect(text).toContain("Destinatário não registrado");
      await checkWidth();
    }

    // O outro projeto tem alerta na fila, mas não deve aparecer neste recorte.
    await status.selectOption("queued");
    expect(
      await query("Aplicar filtros", { project: other, status: "queued" }),
    ).toEqual([]);
    await history.getByText("Nenhuma notificação encontrada.").waitFor();
    await expect.poll(() => cards.count()).toBe(0);
    await db.query(
      `WITH entries AS (INSERT INTO incidents(project_id,hostname)
     SELECT $1,'pagination-'||n||'.test' FROM generate_series(1,50) n RETURNING id)
     INSERT INTO outbox(incident_id) SELECT id FROM entries`,
      [local.project],
    );
    await project.selectOption(local.project);
    const params = { project: local.project, status: "queued" };
    const first = await query("Aplicar filtros", params);
    expect(first).toHaveLength(50);
    const current = await (
      await page.request.get(endpoint + "?" + new URLSearchParams(params))
    ).json();
    expect(current.nextCursor).toBeTruthy();
    const next = await query("Próxima página", {
      ...params,
      cursor: current.nextCursor,
    });
    expect(next).toHaveLength(1);
    expect(new Set([...first, ...next].map((row) => row.id)).size).toBe(51);
    const summary = history.getByText(/Página 2 ·/);
    await expect
      .poll(() => summary.evaluate((el) => el === document.activeElement))
      .toBe(true);
    expect(await query("Página anterior", params)).toEqual(first);
    await query("Próxima página", { ...params, cursor: current.nextCursor });
    expect(await query("Aplicar filtros", params)).toEqual(first);
    await checkWidth();
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
