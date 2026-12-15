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
    const redirect = url.replace("/policies", "/redirect");
    async function enter(target: Locator) {
      await target.waitFor();
      await expect.poll(() => target.isEnabled()).toBe(true);
      await target.press("Enter");
    }
    expect((await page.request.get(url)).status()).toBe(401);
    expect(
      (
        await page.request.post(redirect, {
          headers: { Origin: admin.url },
          data: {},
        })
      ).status(),
    ).toBe(401);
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
      destination: string | null;
    };
    type Policies = { page: Rule; conversion: Rule };
    type Change = { revision: string; changedAt: string; policies: Policies };
    type Snapshot = { revision: string; policies: Policies; history: Change[] };

    const checkbox = (name: string) =>
      page.getByRole("checkbox", { name, exact: true });
    const destination = (name: string) =>
      page.getByRole("textbox", { name, exact: true });
    const enablePage = checkbox("Habilitar página");
    const pausePage = checkbox("Pausar página");
    const enableCta = checkbox("Habilitar CTA");
    const pauseCta = checkbox("Pausar CTA");
    const pagePath = destination("Destino da página");
    const ctaPath = destination("Destino do CTA");

    async function read(): Promise<Snapshot> {
      return (await page.request.get(url)).json();
    }
    async function reload() {
      await enter(
        page.getByRole("button", {
          name: /Recarregar proteção|Descartar rascunhos/,
        }),
      );
      await expect.poll(() => enablePage.isEnabled()).toBe(true);
      return read();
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
        expect(await pagePath.inputValue()).toBe(
          local.urls[0] + rule.destination,
        );
      expect(await ctaPath.count()).toBe(0);
      const history = page.locator(".redirect-history");
      if (!(await history.evaluate((el) => el.hasAttribute("open"))))
        await history.locator("summary").click();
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
      const action =
        JSON.stringify(before.policies.page) === JSON.stringify(policies.page)
          ? "conversion"
          : "page";
      const [res] = await Promise.all([
        page.waitForResponse((r) => r.url() === redirect),
        enter(
          page.getByRole("button", {
            name: action === "page" ? "Salvar página" : "Salvar CTA",
            exact: true,
          }),
        ),
      ]);
      expect(res.status()).toBe(200);
      const { enabled, paused } = policies[action];
      expect(res.request().postDataJSON()).toStrictEqual({
        action,
        policyRevision: before.revision,
        percentageRevision: expect.any(String),
        rule: action === "page" ? policies.page : { enabled, paused },
        rates: { paid: 0, organic: 0, referral: 0, unknown: 0 },
      });
      const saved: Snapshot = (await res.json()).config;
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
    expect(
      (
        await page.request.post(redirect, {
          headers: { Origin: admin.url },
          data: {},
        })
      ).status(),
    ).toBe(403);
    const initial = await read();
    const defaults = { enabled: false, paused: false, destination: null };
    expect(initial).toEqual({
      revision: expect.any(String),
      policies: { page: defaults, conversion: defaults },
      history: [],
    });
    const headers = {
      Origin: admin.url,
      "X-CSRF-Token": (
        await (await page.request.get(admin.url + "/report")).json()
      ).csrf,
    };
    const data = {
      action: "conversion",
      rule: { enabled: true, paused: false },
      policyRevision: initial.revision,
      percentageRevision: (
        await (
          await page.request.get(url.replace("/policies", "/percentages"))
        ).json()
      ).revision,
      rates: { paid: 30, organic: 0, referral: 0, unknown: 0 },
    };
    expect(
      (
        await page.request.post(redirect + "?extra=1", { headers, data })
      ).status(),
    ).toBe(400);
    for (const invalid of [
      { ...data, rule: { ...data.rule, destination: "/" } },
      { ...data, rates: { ...data.rates, paid: 101 } },
      { ...data, action: "other" },
    ]) {
      expect(
        (
          await page.request.post(redirect, { headers, data: invalid })
        ).status(),
      ).toBe(400);
    }
    expect(await read()).toEqual(initial);
    await checkView(initial);

    await pagePath.fill(local.urls[1] + "/pagina/oferta");
    expect(
      await page.getByRole("button", { name: "Salvar página" }).isDisabled(),
    ).toBe(true);
    await pagePath.fill(local.urls[0] + "/pagina/black-friday");
    await enablePage.check();
    const onlyPage = await save(initial, {
      ...initial.policies,
      page: {
        enabled: true,
        paused: false,
        destination: "/pagina/black-friday",
      },
    });
    await enableCta.check();
    await pauseCta.check();
    const first = await save(onlyPage, {
      page: {
        enabled: true,
        paused: false,
        destination: "/pagina/black-friday",
      },
      conversion: { enabled: true, paused: true, destination: "/" },
    });

    await pausePage.check();
    const pausedPage = await save(first, {
      ...first.policies,
      page: { ...first.policies.page, paused: true },
    });
    await pauseCta.uncheck();
    const second = await save(pausedPage, {
      page: { ...first.policies.page, paused: true },
      conversion: { ...first.policies.conversion, paused: false },
    });
    const reloaded = await reload();
    expect(reloaded).toEqual(second);
    await checkView(reloaded);

    await page.reload();
    await openProject();
    const reopened = await read();
    expect(reopened).toEqual(second);
    await checkView(reopened);
    await pausePage.uncheck();
    const external = await saveProjectPolicies(db, local.project, {
      revision: second.revision,
      policies: initial.policies,
    });
    const saveButton = page.getByRole("button", {
      name: "Salvar página",
      exact: true,
    });
    const [conflict] = await Promise.all([
      page.waitForResponse(
        (res) => res.url() === redirect && res.request().method() === "POST",
      ),
      enter(saveButton),
    ]);
    expect(conflict.status()).toBe(409);
    await page
      .getByText(/Configuração alterada em outra sessão/)
      .first()
      .waitFor();
    expect(await saveButton.isDisabled()).toBe(true);
    expect(await enablePage.isChecked()).toBe(true);
    expect(await pausePage.isChecked()).toBe(false);
    const fresh = await reload();
    expect(fresh).toEqual(external);
    await checkView(fresh);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
