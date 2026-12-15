import { saveProjectPolicies } from "../apps/admin/project-policies.js";
import { chromium, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";

test("T5 • políticas independentes de página e CTA com histórico UTC em 360 px", async () => {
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
    const url = `${admin.url}/projects/${local.project}/policies`;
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
    type Rule = {
      enabled: boolean;
      paused: boolean;
      destination: "/" | "/vendas" | null;
    };
    type Policies = { page: Rule; conversion: Rule };
    type Change = { revision: string; changedAt: string; policies: Policies };
    type Snapshot = { revision: string; policies: Policies; history: Change[] };

    const checkbox = (name: string) =>
      page.getByRole("checkbox", { name, exact: true });
    const destination = (name: string) =>
      page.getByRole("combobox", { name, exact: true });
    const enablePage = checkbox("Habilitar página");
    const pausePage = checkbox("Pausar página");
    const enableCta = checkbox("Habilitar CTA");
    const pauseCta = checkbox("Pausar CTA");
    const pagePath = destination("Destino da página");
    const ctaPath = destination("Destino do CTA");

    async function submit(
      label: string,
      body?: Pick<Snapshot, "revision" | "policies">,
    ): Promise<Snapshot> {
      const method = body ? "POST" : "GET";
      const [response] = await Promise.all([
        page.waitForResponse(
          (res) => res.url() === url && res.request().method() === method,
        ),
        enter(page.getByRole("button", { name: label, exact: true })),
      ]);
      expect(response.status()).toBe(200);
      if (body) expect(response.request().postDataJSON()).toStrictEqual(body);
      return response.json();
    }

    async function checkView(snapshot: Snapshot) {
      await enablePage.waitFor();
      await expect.poll(() => enablePage.isEnabled()).toBe(true);
      const { page: rule, conversion } = snapshot.policies;
      expect(await enablePage.isChecked()).toBe(rule.enabled);
      expect(await pausePage.isChecked()).toBe(rule.paused);
      expect(await enableCta.isChecked()).toBe(conversion.enabled);
      expect(await pauseCta.isChecked()).toBe(conversion.paused);
      if (rule.destination)
        expect(await pagePath.inputValue()).toBe(rule.destination);
      if (conversion.destination)
        expect(await ctaPath.inputValue()).toBe(conversion.destination);
      // O histórico deve aparecer junto da configuração, sem outra consulta manual.
      for (const change of snapshot.history) {
        expect(new Date(change.changedAt).toISOString()).toBe(change.changedAt);
        const stamp = page.locator(`time[datetime="${change.changedAt}"]`);
        await stamp.waitFor();
        expect(await stamp.innerText()).toContain("UTC");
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

    async function save(before: Snapshot, policies: Policies) {
      const saved = await submit("Salvar políticas", {
        revision: before.revision,
        policies,
      });
      expect(saved.revision).not.toBe(before.revision);
      expect(saved.policies).toEqual(policies);
      expect(saved.history).toHaveLength(before.history.length + 1);
      expect(saved.history).toEqual(
        expect.arrayContaining([
          ...before.history,
          { revision: saved.revision, changedAt: expect.any(String), policies },
        ]),
      );
      await checkView(saved);
      return saved;
    }

    await openProject();
    expect((await page.request.get(url + "?extra=1")).status()).toBe(400);
    expect(
      (
        await page.request.post(url, {
          headers: { Origin: admin.url },
          data: {},
        })
      ).status(),
    ).toBe(403);
    const initial = await submit("Ver políticas");
    const defaults = { enabled: false, paused: false, destination: null };
    expect(initial).toEqual({
      revision: expect.any(String),
      policies: { page: defaults, conversion: defaults },
      history: [],
    });
    await checkView(initial);

    await pagePath.selectOption("/vendas");
    await enablePage.check();
    await ctaPath.selectOption("/");
    await enableCta.check();
    await pauseCta.check();
    const first = await save(initial, {
      page: { enabled: true, paused: false, destination: "/vendas" },
      conversion: { enabled: true, paused: true, destination: "/" },
    });

    await pausePage.check();
    await pauseCta.uncheck();
    const second = await save(first, {
      page: { ...first.policies.page, paused: true },
      conversion: { ...first.policies.conversion, paused: false },
    });
    const reloaded = await submit("Recarregar políticas");
    expect(reloaded).toEqual(second);
    await checkView(reloaded);

    await page.reload();
    await openProject();
    const reopened = await submit("Ver políticas");
    expect(reopened).toEqual(second);
    await checkView(reopened);
    await pausePage.uncheck();
    const external = await saveProjectPolicies(db, local.project, {
      revision: second.revision,
      policies: initial.policies,
    });
    const saveButton = page.getByRole("button", {
      name: "Salvar políticas",
      exact: true,
    });
    const [conflict] = await Promise.all([
      page.waitForResponse(
        (res) => res.url() === url && res.request().method() === "POST",
      ),
      enter(saveButton),
    ]);
    expect(conflict.status()).toBe(409);
    await page
      .getByText(/Políticas alteradas em outra sessão/)
      .first()
      .waitFor();
    expect(await saveButton.isDisabled()).toBe(true);
    expect(await enablePage.isChecked()).toBe(true);
    expect(await pausePage.isChecked()).toBe(false);
    const fresh = await submit("Recarregar políticas");
    expect(fresh).toEqual(external);
    await checkView(fresh);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
