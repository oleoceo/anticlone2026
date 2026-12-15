import { chromium, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";

test("T5 • percentuais independentes por teclado e persistência em 360 px", async () => {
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
    );
    cleanup.unshift(() => admin.app.close());
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
      timezoneId: "America/Sao_Paulo",
    });
    page.setDefaultTimeout(5000);
    const url = `${admin.url}/projects/${local.project}/percentages`;
    const redirect = url.replace("/percentages", "/redirect");
    async function enter(target: Locator) {
      await target.waitFor();
      await expect.poll(() => target.isEnabled()).toBe(true);
      await target.press("Enter");
    }
    expect((await page.request.get(url)).status()).toBe(401);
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
      await page
        .getByRole("tab", { name: "Proteção", exact: true })
        .press("Enter");
    }
    const panel = page.getByRole("region", {
      name: "Redirecionamentos",
      exact: true,
    });
    const notice = panel.getByText(/equivale a 0%/);
    const control = (label: string) =>
      panel.getByRole("combobox", { name: label, exact: true });
    const labels = ["Página", "CTA"].flatMap((action) =>
      ["Pago", "Orgânico", "Referência", "Direto ou desconhecido"].map(
        (category) => action + " · " + category,
      ),
    );
    const values = Array.from({ length: 11 }, (_, index) => String(index * 10));
    const writes: string[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST" && req.url() === redirect)
        writes.push(req.url());
    });

    async function submit(button: string, method: "GET" | "POST") {
      const [response] = await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url() === (method === "GET" ? url : redirect) &&
            res.request().method() === method,
        ),
        enter(panel.getByRole("button", { name: button, exact: true })),
      ]);
      expect(response.status()).toBe(200);
      await response.finished();
      await notice.waitFor();
      await expect.poll(() => control(labels[0]).isEnabled()).toBe(true);
    }
    async function checkMatrix(expected: Record<string, string>) {
      await notice.waitFor();
      expect(
        await panel.locator("fieldset").getByRole("combobox").count(),
      ).toBe(8);
      for (const label of labels) {
        expect(await control(label).inputValue(), label).toBe(
          expected[label] ?? "0",
        );
      }
      const overflow = await page.evaluate(
        () =>
          Math.max(
            document.body.scrollWidth,
            document.documentElement.scrollWidth,
          ) - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    }

    await openProject();
    expect((await page.request.get(url + "?extra=1")).status()).toBe(400);
    expect(
      (
        await page.request.post(url, {
          data: {},
          headers: { Origin: admin.url },
        })
      ).status(),
    ).toBe(403);
    await control(labels[0]).waitFor();
    await checkMatrix({});
    for (const label of labels) {
      const options = await control(label)
        .locator("option")
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("value")),
        );
      expect(options, label).toEqual(values);
    }

    // A mesma categoria nas duas ações detecta qualquer acoplamento dos seletores.
    const pagePaid = control("Página · Pago");
    const conversionPaid = control("CTA · Pago");
    await pagePaid.press("ArrowDown");
    await pagePaid.press("ArrowDown");
    await checkMatrix({ "Página · Pago": "20" });
    await conversionPaid.press("End");
    await conversionPaid.press("ArrowUp");
    const edited = { "Página · Pago": "20", "CTA · Pago": "90" };
    await checkMatrix(edited);
    expect(writes).toEqual([]);
    await submit("Salvar página", "POST");
    await checkMatrix(edited);
    const stored = await (await page.request.get(url)).json();
    expect(stored.percentages.page.paid).toBe(20);
    expect(stored.percentages.conversion.paid).toBe(0);
    await submit("Salvar CTA", "POST");
    await submit("Recarregar proteção", "GET");
    await checkMatrix(edited);

    // Uma nova montagem não pode reaproveitar os valores do rascunho.
    await page.reload();
    await openProject();
    await control(labels[0]).waitFor();
    await checkMatrix(edited);
    expect(writes).toEqual([redirect, redirect]);

    await pagePaid.press("ArrowUp");
    await page.getByLabel("Destino da página").selectOption("/vendas");
    await page.getByLabel("Habilitar página").check();
    await db.query(
      "UPDATE projects SET percentage_revision=gen_random_uuid(),protection_rates[1]=70 WHERE id=$1",
      [local.project],
    );
    const [conflict] = await Promise.all([
      page.waitForResponse(
        (r) => r.url() === redirect && r.request().method() === "POST",
      ),
      enter(panel.getByRole("button", { name: "Salvar página" })),
    ]);
    expect(conflict.status()).toBe(409);
    const snapshot = await (
      await page.request.get(url.replace("/percentages", "/policies"))
    ).json();
    expect(snapshot.history).toEqual([]);
    expect(snapshot.policies.page.enabled).toBe(false);
    const feedback = panel.getByText(/Configuração alterada em outra sessão/);
    await feedback.waitFor();
    await expect
      .poll(() => feedback.evaluate((el) => document.activeElement === el))
      .toBe(true);
    expect(
      await panel.getByRole("button", { name: "Salvar página" }).isDisabled(),
    ).toBe(true);
    await checkMatrix({ ...edited, "Página · Pago": "10" });
    await submit("Descartar rascunhos e recarregar", "GET");
    await checkMatrix({ ...edited, "Página · Pago": "70" });
    expect(writes).toEqual([redirect, redirect, redirect]);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
