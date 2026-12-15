import { listPages } from "../apps/admin/pages.js";
import { savePageCta } from "../apps/admin/page-ctas.js";
import {
  readProjectPolicies,
  saveProjectPolicies,
} from "../apps/admin/project-policies.js";
import {
  readProjectPercentages,
  saveProjectPercentages,
} from "../apps/admin/project-percentages.js";
import { chromium, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";

test("T5 • avaliação privada por ocorrência e código da cópia em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    let time = Date.now();
    const admin = await startAdmin(
      db,
      async () => ({ sources: [], incidents: [] }),
      0,
      () => time,
      local.testNotification,
      local.id,
      local.kit,
      local,
    );
    cleanup.unshift(() => admin.app.close());
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
      timezoneId: "America/Sao_Paulo",
    });
    page.setDefaultTimeout(5000);
    const url = `${admin.url}/lab/policy-evaluation`;
    async function enter(target: Locator) {
      await target.waitFor();
      await expect.poll(() => target.isEnabled()).toBe(true);
      await target.press("Enter");
    }
    const headers = { Origin: admin.url };
    expect((await page.request.post(url, { headers })).status()).toBe(401);
    await page.goto(local.urls[0] + "/vendas");
    expect(await page.locator("#session-code").count()).toBe(0);
    const accepted = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        r.status() === 202 &&
        JSON.parse(r.request().postData()!).origin === local.urls[1],
    );
    await page.goto(local.urls[1] + "/vendas");
    await accepted;
    await local.drain();
    const stored = () =>
      page.evaluate(
        (key) => localStorage.getItem(key),
        "anticlone.session.v1." + local.id,
      );
    const before = await stored();
    await page.clock.setFixedTime(new Date(Date.now() + 120000));

    await enter(page.getByRole("button", { name: "Mostrar código da sessão" }));
    const sessionId = await page
      .getByLabel("Código da sessão de teste")
      .inputValue();
    expect(sessionId).toHaveLength(36);
    expect((await stored()) === before).toBe(true);
    await page.evaluate(() =>
      window.dispatchEvent(new StorageEvent("storage", { key: "other" })),
    );
    expect(await page.locator("#session-code input").isVisible()).toBe(true);
    await enter(page.getByRole("button", { name: "Ocultar código" }));
    expect(await page.locator("#session-code input").inputValue()).toBe("");

    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await enter(page.getByRole("button", { name: "Entrar" }));
    async function openProject(id: string) {
      await page.locator(".dashboard .metrics").waitFor();
      await enter(
        page
          .getByRole("navigation", { name: "Principal" })
          .getByRole("button", { name: "Meus projetos" }),
      );
      const projects = page.getByRole("region", { name: "Lista de projetos" });
      await projects.getByLabel("Buscar projetos").fill(id);
      await enter(projects.getByRole("button").filter({ hasText: id }));
    }
    await openProject(local.project);
    const panel = page.getByRole("region", {
      name: "Avaliação local de políticas",
      exact: true,
    });
    await panel.waitFor();
    const sections = page.getByRole("group", {
      name: "Seções do projeto",
      exact: true,
    });
    const group = (name: string) =>
      sections.getByRole("group", { name, exact: true });
    async function checkGroups(linked: boolean) {
      await sections.waitFor();
      const groups = [
        ["Configurar proteção", "Políticas", "Percentuais", "Páginas"],
        ...(linked ? [["Testar", "Guia", "Avaliar"]] : []),
        ["Acompanhar", "Resumo", "Incidentes", "Alertas"],
        ["Administrar", "Cadastro", "Origens", "Instalações"],
      ];
      expect(await sections.getByRole("group").count()).toBe(groups.length);
      for (const [name, ...labels] of groups) {
        const buttons = group(name).getByRole("button");
        expect(await buttons.count()).toBe(labels.length);
        for (const label of labels) {
          const button = group(name).getByRole("button", {
            name: label,
            exact: true,
          });
          expect(await button.isVisible()).toBe(true);
          expect(
            await button.evaluate((el) => {
              const rect = el.getBoundingClientRect();
              return (
                rect.left >= 0 &&
                rect.right <= innerWidth &&
                el.scrollWidth <= el.clientWidth
              );
            }),
          ).toBe(true);
        }
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(360);
    }
    await checkGroups(true);
    async function checkFocus(id: string) {
      await expect
        .poll(() =>
          page.locator("#section-" + id).evaluate((el) => {
            const rect = el.getBoundingClientRect();
            return (
              el.matches(":focus-visible") &&
              rect.top >= 0 &&
              rect.bottom <= innerHeight
            );
          }),
        )
        .toBe(true);
    }
    const guide = group("Testar").getByRole("button", {
      name: "Guia",
      exact: true,
    });
    await enter(guide);
    await checkFocus("guide");
    await enter(
      group("Administrar").getByRole("button", {
        name: "Cadastro",
        exact: true,
      }),
    );
    await checkFocus("registration");
    await guide.focus();
    await page.keyboard.press("Tab");
    expect(
      await group("Testar")
        .getByRole("button", { name: "Avaliar", exact: true })
        .evaluate((el) => el.matches(":focus-visible")),
    ).toBe(true);
    await page.keyboard.press("Enter");
    await checkFocus("evaluation");
    const data = {
      projectId: local.project,
      sessionId,
      path: "/vendas",
      source: "/checkout",
      traffic: "paid",
      withinPageDeadline: true,
    };
    expect((await page.request.post(url, { headers, data })).status()).toBe(
      403,
    );
    const { csrf } = await (
      await page.request.get(admin.url + "/report")
    ).json();
    const post = (body: object, query = "") =>
      page.request.post(url + query, {
        headers: { ...headers, "X-CSRF-Token": csrf },
        data: body,
      });
    expect(
      (await post({ ...data, projectId: crypto.randomUUID() })).status(),
    ).toBe(404);
    expect((await post({ ...data, source: "/other" })).status()).toBe(400);
    expect((await post({ ...data, extra: true })).status()).toBe(400);
    expect((await post(data, "?x=1")).status()).toBe(400);
    const code = panel.getByLabel("Código da sessão de teste");
    await code.fill(sessionId);
    await panel.getByLabel("Rota da cópia").selectOption("/vendas");
    await panel.getByLabel("Tráfego de teste").selectOption("paid");
    const submit = panel.getByRole("button", { name: "Avaliar políticas" });
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.url() === url),
      enter(submit),
    ]);
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"]).toBe("no-store");
    expect(await res.text()).not.toContain(sessionId);
    await panel.getByRole("heading", { name: "Conversão (CTA)" }).waitFor();
    expect(await panel.getByText("Política desabilitada").count()).toBe(2);
    await expect
      .poll(() =>
        panel
          .getByRole("status")
          .evaluate((el) => el === document.activeElement),
      )
      .toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await panel.getByText("Monitoramento", { exact: true }).waitFor();
    await panel
      .getByText("Nenhuma ação selecionada", { exact: true })
      .waitFor();
    expect(await panel.getByRole("link").count()).toBe(0);
    const projectId = local.project;
    const targetPage = (await listPages(db, projectId))!.find(
      (item) => item.path === data.path,
    )!;
    const rule = { enabled: true, paused: false, destination: "/" };
    await saveProjectPolicies(db, projectId, {
      revision: (await readProjectPolicies(db, projectId))!.revision,
      policies: { page: rule, conversion: rule },
    });
    const rates = { paid: 100, organic: 0, referral: 0, unknown: 100 };
    await saveProjectPercentages(db, projectId, {
      revision: (await readProjectPercentages(db, projectId))!.revision,
      percentages: { page: rates, conversion: rates },
    });
    await savePageCta(db, projectId, targetPage.id, {
      revision: null,
      name: "Plano",
      source: data.source,
      destination: "/checkout/premium",
    });

    await code.fill(sessionId);
    await enter(submit);
    const observations = async () =>
      (
        await db.query(
          "SELECT count(*) FROM observations WHERE installation_id=$1",
          [local.id],
        )
      ).rows[0].count;
    const count = await observations();
    for (const [label, path] of [
      ["página", "/?mode=manual"],
      ["CTA", "/checkout/premium"],
    ]) {
      const link = panel.getByRole("link", {
        name: "Testar destino de " + label + " em nova aba",
      });
      await link.waitFor();
      expect(await link.getAttribute("href")).toBe(local.urls[0] + path);
      const [popup] = await Promise.all([
        page.waitForEvent("popup"),
        link.press("Enter"),
      ]);
      await popup.waitForLoadState();
      expect(popup.url()).toBe(local.urls[0] + path);
      expect(
        await popup.evaluate(
          () => window.opener === null && document.referrer === "",
        ),
      ).toBe(true);
      await popup.close();
    }
    await panel.getByText("Proteção combinada", { exact: true }).waitFor();
    await panel
      .getByText("Página e CTA selecionados", { exact: true })
      .waitFor();
    const launch = panel.getByRole("link", {
      name: "Executar cenário em nova aba",
    });
    const scenarioUrl = async () =>
      admin.url + (await launch.getAttribute("href"));
    const firstUrl = await scenarioUrl();
    const stranger = await browser.newContext();
    try {
      expect((await stranger.request.get(firstUrl)).status()).toBe(401);
    } finally {
      await stranger.close();
    }
    const copyResponses: number[] = [];
    page.context().on("response", (r) => {
      if (r.url().startsWith(local.urls[1] + "/vendas?trial="))
        copyResponses.push(r.status());
    });
    const [landing] = await Promise.all([
      page.waitForEvent("popup"),
      launch.press("Enter"),
    ]);
    async function expectStatusFocus() {
      await expect
        .poll(() =>
          panel
            .locator("p[role=status]")
            .first()
            .evaluate((el) => el === document.activeElement),
        )
        .toBe(true);
    }
    await landing.waitForLoadState();
    await expectStatusFocus();
    await landing
      .locator("#lab-paint")
      .filter({ hasText: /^[^0-9]*[0-9]+ ms$/ })
      .waitFor();
    expect(landing.url()).toBe(local.urls[0] + "/?mode=manual");
    expect(
      await landing.evaluate(
        () => window.opener === null && document.referrer === "",
      ),
    ).toBe(true);
    expect(copyResponses).toContain(303);
    await landing.close();
    expect((await page.request.get(firstUrl)).status()).toBe(410);
    expect(await observations()).toBe(count);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await panel.getByLabel("Prazo de teste da página").selectOption("late");
    await enter(submit);
    await panel.getByRole("link", { name: /Testar destino de CTA/ }).waitFor();
    await panel.getByText("Somente CTA selecionado", { exact: true }).waitFor();
    await panel.getByText("Proteção combinada", { exact: true }).waitFor();
    expect(await panel.getByRole("link").count()).toBe(2);
    const [offer] = await Promise.all([
      page.waitForEvent("popup"),
      launch.press("Enter"),
    ]);
    expect(offer.url().startsWith(local.urls[1] + "/vendas?trial=")).toBe(true);
    expect(offer.url()).not.toContain(sessionId);
    expect((await page.request.get(offer.url())).status()).toBe(410);
    const clickUrl = new URL(
      (await offer.getByRole("link").getAttribute("href"))!,
      offer.url(),
    );
    expect(clickUrl.pathname).toBe("/checkout");
    await offer
      .getByRole("link", { name: "Abrir checkout de teste" })
      .press("Enter");
    await offer.waitForURL(local.urls[0] + "/checkout/premium");
    expect(await offer.evaluate(() => document.referrer)).toBe("");
    expect((await page.request.get(clickUrl.href)).status()).toBe(410);
    await offer.close();
    expect(await observations()).toBe(count);
    const response = await post(data);
    const { scenario } = await response.json();
    expect(scenario).toMatch(/^[a-f0-9]{48}$/);
    const write = await page.request.post(admin.url + "/projects", {
      headers: { ...headers, "X-CSRF-Token": csrf },
      data: { name: "Projeto novo", originalOrigin: "http://127.0.0.1:37816" },
    });
    expect(write.ok()).toBe(true);
    expect(
      (
        await page.request.get(admin.url + "/lab/scenario/" + scenario)
      ).status(),
    ).toBe(410);
    const next = (await (await post(data)).json()).scenario;
    expect(next).toMatch(/^[a-f0-9]{48}$/);
    time += 30000;
    expect(
      (await page.request.get(admin.url + "/lab/scenario/" + next)).status(),
    ).toBe(410);
    const stale = panel.getByText(/Avaliação desatualizada/);
    async function invalidate() {
      await page.evaluate(() => {
        const other = new BroadcastChannel("anticlone-admin");
        other.postMessage("policy-inputs-changed");
        other.close();
      });
      await stale.waitFor();
    }
    const deadline = panel.getByLabel("Prazo de teste da página");
    async function checkDraft(expectedDeadline: string) {
      expect(await stale.isVisible()).toBe(true);
      expect(await panel.locator("article").count()).toBe(0);
      expect(await panel.getByRole("link").count()).toBe(0);
      expect((await code.inputValue()) === sessionId).toBe(true);
      expect(await panel.getByLabel("Rota da cópia").inputValue()).toBe(
        data.path,
      );
      expect(await panel.getByLabel("Oferta para avaliação").inputValue()).toBe(
        data.source,
      );
      expect(await panel.getByLabel("Tráfego de teste").inputValue()).toBe(
        data.traffic,
      );
      expect(await deadline.inputValue()).toBe(expectedDeadline);
    }
    await enter(submit);
    await launch.waitFor();
    await panel.locator("article").first().waitFor();
    await launch.focus();
    await invalidate();
    await expectStatusFocus();
    await enter(submit);
    await launch.waitFor();
    await code.focus();
    await invalidate();
    expect(await code.evaluate((el) => el === document.activeElement)).toBe(
      true,
    );
    await checkDraft("late");
    for (const viewport of [
      { width: 520, height: 296 },
      { width: 360, height: 740 },
    ]) {
      await page.setViewportSize(viewport);
      const order = await page
        .locator('h2[id^="section-"]')
        .evaluateAll((nodes) => nodes.map((node) => node.id.slice(8)));
      expect(order).toEqual([
        "policies",
        "percentages",
        "pages",
        "guide",
        "evaluation",
        "summary",
        "incidents",
        "alerts",
        "registration",
        "origins",
        "installations",
      ]);
      await enter(
        group("Configurar proteção").getByRole("button", {
          name: "Percentuais",
        }),
      );
      await checkFocus("percentages");
      await enter(group("Testar").getByRole("button", { name: "Avaliar" }));
      await checkFocus("evaluation");
      await checkDraft("late");
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }

    await deadline.selectOption("within");
    await stale.waitFor({ state: "hidden" });
    await page.route(
      url,
      async (route) => {
        const response = await route.fetch();
        await invalidate();
        await route.fulfill({ response });
      },
      { times: 1 },
    );
    const [delayed] = await Promise.all([
      page.waitForResponse(url),
      enter(submit),
    ]);
    expect(delayed.status()).toBe(200);
    expect((await delayed.json()).scenario).toMatch(/^[a-f0-9]{48}$/);
    await expect.poll(() => submit.isEnabled()).toBe(true);
    await checkDraft("within");
    await expectStatusFocus();

    await deadline.selectOption("late");
    await stale.waitFor({ state: "hidden" });
    await page.route(
      url,
      async (route) => {
        await invalidate();
        await route.fulfill({ status: 503 });
      },
      { times: 1 },
    );
    const [failure] = await Promise.all([
      page.waitForResponse(url),
      enter(submit),
    ]);
    expect(failure.status()).toBe(503);
    await expect.poll(() => submit.isEnabled()).toBe(true);
    await checkDraft("late");
    expect(await page.locator("#admin-feedback").innerText()).toBe("");

    await code.fill(crypto.randomUUID());
    expect(await panel.locator("article").count()).toBe(0);
    await enter(submit);
    await panel.getByText(/Avaliação indisponível/).waitFor();
    expect(await panel.locator("article").count()).toBe(0);

    const { id } = await write.json();
    expect(id).toBeTruthy();
    await enter(
      page
        .getByRole("navigation", { name: "Principal" })
        .getByRole("button", { name: "Dashboard", exact: true }),
    );
    await openProject(id);
    await checkGroups(false);
    expect(await group("Testar").count()).toBe(0);
    expect(
      await sections.getByRole("button", { name: /^(Guia|Avaliar)$/ }).count(),
    ).toBe(0);
    expect(await panel.count()).toBe(0);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
