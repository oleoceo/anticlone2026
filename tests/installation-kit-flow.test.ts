import type { InstallationKit } from "../apps/lab/kit.js";
import { chromium, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • kit manual do laboratório por teclado em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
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
    const url = `${admin.url}/projects/${local.project}/installations/${local.id}/kit`;
    expect((await page.request.get(url)).status()).toBe(401);

    async function enter(target: Locator) {
      await target.waitFor();
      await expect.poll(() => target.isEnabled()).toBe(true);
      await target.press("Enter");
    }
    const traffic: string[] = [];
    page.on("request", (request) => {
      const target = new URL(request.url());
      if (
        local.urls.includes(target.origin) ||
        ["/events", "/v1/observations"].includes(target.pathname)
      )
        traffic.push(request.url());
    });
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await enter(page.getByRole("button", { name: "Entrar" }));
    await enter(
      page
        .getByRole("navigation", { name: "Principal" })
        .getByRole("button", { name: "Meus projetos" }),
    );
    expect((await page.request.get(url + "?source=runtime")).status()).toBe(
      400,
    );
    for (const id of [local.project, local.id]) {
      expect(
        (await page.request.get(url.replace(id, crypto.randomUUID()))).status(),
      ).toBe(404);
    }
    const projects = page.getByRole("region", { name: "Lista de projetos" });
    await projects.getByLabel("Buscar projetos").fill(local.project);
    await enter(
      projects.getByRole("button").filter({ hasText: local.project }),
    );
    await page
      .getByRole("tab", { name: "Instalação", exact: true })
      .press("Enter");
    const panel = page
      .getByRole("region", { name: "Instalações do projeto" })
      .getByRole("article")
      .filter({ hasText: local.id })
      .getByRole("region", { name: "Kit de instalação" });
    async function consult(name: string) {
      const [response] = await Promise.all([
        page.waitForResponse(url),
        enter(panel.getByRole("button", { name, exact: true })),
      ]);
      expect(response.request().method()).toBe("GET");
      expect(response.status()).toBe(200);
      expect(response.headers()["cache-control"]).toContain("no-store");
      return response.json();
    }
    async function checkWidth(stage: string) {
      const overflow = await page.evaluate(
        () =>
          Math.max(
            document.documentElement.scrollWidth,
            document.body.scrollWidth,
          ) - document.documentElement.clientWidth,
      );
      expect(overflow, stage).toBeLessThanOrEqual(0);
    }
    const planUrl = url.replace("/kit", "/endpoints/https-plan");
    const plan = page.getByRole("region", { name: "Homologação HTTPS" });
    const savedSummary = plan.getByRole("group", {
      name: "Destinos HTTPS salvos",
    });
    const [initialPlan] = await Promise.all([
      page.waitForResponse(planUrl),
      enter(plan.getByRole("button", { name: "Configurar endereços" })),
    ]);
    expect(initialPlan.status()).toBe(200);
    await plan.getByLabel("Endereço HTTPS 1").waitFor({ state: "visible" });
    expect(await savedSummary.count()).toBe(0);
    await plan
      .getByLabel("Endereço HTTPS 1")
      .fill("https://first.example.test/events");
    await plan
      .getByLabel("Endereço HTTPS 2")
      .fill("https://second.example.test/events");
    await plan
      .getByLabel("Distribuição dos scripts")
      .selectOption("individual");
    await plan.getByLabel("Destino do independente").selectOption("2");
    await checkWidth("Endereços em 360 px");
    const [saved] = await Promise.all([
      page.waitForResponse(planUrl),
      enter(plan.getByRole("button", { name: "Salvar endereços" })),
    ]);
    expect(saved.status()).toBe(200);
    expect(saved.headers()["cache-control"]).toContain("no-store");
    const stored = await saved.json();
    expect(stored).toMatchObject({
      main: 1,
      extra: 2,
      shared: false,
      first: "https://first.example.test/events",
      second: "https://second.example.test/events",
    });
    async function expectSavedSummary(
      principal = stored.first,
      independent = stored.second,
      sameOrigin = false,
    ) {
      await savedSummary.waitFor({ state: "visible" });
      await savedSummary.getByText("Principal").waitFor();
      await savedSummary.getByText("Independente").waitFor();
      await savedSummary.getByText("Ativação pendente").waitFor();
      const entries = await savedSummary.locator("dl div").all();
      expect(entries).toHaveLength(2);
      expect(await entries[0].locator("dt").innerText()).toBe("Principal");
      expect(await entries[0].locator("dd").innerText()).toBe(principal);
      expect(await entries[1].locator("dt").innerText()).toBe("Independente");
      expect(await entries[1].locator("dd").innerText()).toBe(independent);
      const notice = savedSummary.getByText(
        "Os destinos salvos têm a mesma origem.",
      );
      if (sameOrigin) await notice.waitFor({ state: "visible" });
      else expect(await notice.count()).toBe(0);
      const text = (await savedSummary.textContent()) ?? "";
      expect(text).not.toContain("unsaved.example.test");
      expect(text).not.toContain("corrected.example.test");
      expect(await savedSummary.locator("a, [role='link']").count()).toBe(0);
    }
    await plan.getByText(/Cadastro salvo/).waitFor();
    await expectSavedSummary();
    const invalid = "https://first.example.test/site/../outro";
    const unsaved = "https://unsaved.example.test";
    const firstField = plan.getByLabel("Endereço HTTPS 1");
    const secondField = plan.getByLabel("Endereço HTTPS 2");
    async function expectClear(text: string) {
      for (const input of [firstField, secondField]) {
        expect(await input.getAttribute("aria-invalid")).not.toBe("true");
        expect(await input.getAttribute("aria-describedby")).toBeNull();
      }
      expect(await plan.getByText(text, { exact: true }).count()).toBe(0);
    }
    for (const [field, first, second, message] of [
      ["first", invalid, unsaved, "Endereço HTTPS 1 inválido"],
      ["second", unsaved, invalid, "Endereço HTTPS 2 inválido"],
      [
        "both",
        unsaved,
        "https://UNSAVED.example.test:443/",
        "Os endereços HTTPS 1 e 2 apontam para o mesmo destino",
      ],
    ] as const) {
      await firstField.fill(first);
      await secondField.fill(second);
      const focused = field === "second" ? secondField : firstField;
      async function rejectDraft() {
        const [rejected] = await Promise.all([
          page.waitForResponse(planUrl),
          enter(plan.getByRole("button", { name: "Salvar endereços" })),
        ]);
        expect(rejected.status()).toBe(400);
        expect(await rejected.json()).toEqual({
          error: "invalid_https_plan",
          field,
        });
        const feedback = page.locator("#admin-feedback");
        await feedback.filter({ hasText: message }).waitFor();
        expect(await feedback.innerText()).not.toContain("example.test");
        await expect
          .poll(() =>
            focused.evaluate((input) => input.matches(":enabled:focus")),
          )
          .toBe(true);
        const text = await feedback.innerText();
        for (const [input, name] of [
          [firstField, "first"],
          [secondField, "second"],
        ] as const) {
          const marked = field === "both" || field === name;
          expect((await input.getAttribute("aria-invalid")) === "true").toBe(
            marked,
          );
          const id = await input.getAttribute("aria-describedby");
          if (!marked) {
            expect(id).toBeNull();
            continue;
          }
          expect(id).toBeTruthy();
          const description = plan.locator(`[id="${id}"]`);
          await description.waitFor({ state: "visible" });
          expect(await description.innerText()).toBe(text);
        }
        return text;
      }
      const feedbackText = await rejectDraft();
      await plan.getByText("Alterações ainda não salvas.").waitFor();
      await expectSavedSummary();
      for (const [input, value] of [
        [firstField, first],
        [secondField, second],
      ] as const) {
        expect(await input.inputValue()).toBe(value);
        expect(await input.isEditable()).toBe(true);
      }
      await checkWidth("Recusa em 360 px · " + field);
      const correction = field === "first" ? firstField : secondField;
      await correction.fill("https://corrected.example.test/events");
      await expectClear(feedbackText);
      await expectSavedSummary();
      // Reload with a fresh error so the edit cannot mask a stale description.
      await correction.fill(field === "first" ? first : second);
      await rejectDraft();
      const [reload] = await Promise.all([
        page.waitForResponse(planUrl),
        enter(plan.getByRole("button", { name: "Recarregar cadastro" })),
      ]);
      expect(reload.request().method()).toBe("GET");
      expect(reload.status()).toBe(200);
      expect(await reload.json()).toEqual(stored);
      await plan.getByText(/Cadastro salvo/).waitFor();
      expect(await firstField.inputValue()).toBe(stored.first);
      expect(await secondField.inputValue()).toBe(stored.second);
      await expectClear(feedbackText);
      await expectSavedSummary();
    }
    const data = saved.request().postDataJSON();
    const headers = {
      Origin: admin.url,
      "X-CSRF-Token": (
        await (await page.request.get(admin.url + "/report")).json()
      ).csrf,
    };
    expect(
      (
        await page.request.post(planUrl, {
          data,
          headers: { Origin: admin.url },
        })
      ).status(),
    ).toBe(403);
    expect((await page.request.post(planUrl, { data, headers })).status()).toBe(
      409,
    );
    for (const first of [
      "http://other.example.test",
      "https://user:pass@example.test",
      "https://example.test?a=1",
      "https://127.0.0.1",
      "https://example.test/#bad",
      "https://example.test/site/../outro",
      "https://example.test/site/.",
      stored.second,
    ]) {
      expect(
        (
          await page.request.post(planUrl, {
            data: { ...stored, first },
            headers,
          })
        ).status(),
      ).toBe(400);
    }
    expect(
      (
        await page.request.get(
          planUrl.replace(local.project, crypto.randomUUID()),
        )
      ).status(),
    ).toBe(404);
    expect(await (await page.request.get(planUrl)).json()).toEqual(stored);
    await plan.getByLabel("Distribuição dos scripts").selectOption("shared");
    await plan.getByLabel("Destino compartilhado").selectOption("2");
    const [sharedSaved] = await Promise.all([
      page.waitForResponse(planUrl),
      enter(plan.getByRole("button", { name: "Salvar endereços" })),
    ]);
    expect(sharedSaved.status()).toBe(200);
    const sharedStored = await sharedSaved.json();
    expect(sharedStored).toMatchObject({
      main: 2,
      extra: 2,
      shared: true,
      first: stored.first,
      second: stored.second,
    });
    expect(sharedStored.revision).not.toBe(stored.revision);
    await plan.getByText(/Cadastro salvo/).waitFor();
    await expectSavedSummary(stored.second, stored.second, true);
    await checkWidth("Mesma origem em 360 px");
    await page
      .getByRole("button", { name: "Ver versões", exact: true })
      .click();
    await page.getByLabel("Versão do Bootstrap").selectOption("1.1.0");
    await page
      .getByRole("button", { name: "Ver endpoints da instalação" })
      .click();
    await page.getByLabel("Modo dos endpoints").selectOption("individual");
    await page.getByLabel("Endpoint do Runtime").selectOption("alternate");
    for (const action of ["Salvar versões", "Salvar endpoints"]) {
      await consult("Gerar kit");
      await panel.getByLabel("Bloco principal").waitFor();
      await enter(page.getByRole("button", { name: action, exact: true }));
      await panel.getByLabel("Bloco principal").waitFor({ state: "detached" });
      expect(await panel.getByLabel("Bloco independente").count()).toBe(0);
      await page.getByText(/Kit anterior removido/).waitFor();
    }
    for (const action of ["Gerar kit", "Atualizar kit"]) {
      const kit: InstallationKit = await consult(action);
      expect(kit).toMatchObject({
        projectId: local.project,
        installationId: local.id,
      });
      expect(JSON.stringify(kit)).not.toContain("example.test");
      const primary = panel.getByRole("article", { name: "Script principal" });
      const independent = panel.getByRole("article", {
        name: "Script independente",
      });
      expect(
        await panel.getByText("URL de envio", { exact: true }).count(),
      ).toBe(0);
      await primary.getByText("Destino 2 · Alternativo").waitFor();
      await primary
        .getByText(new URL(local.alternateEndpoint).origin, { exact: true })
        .waitFor();
      await independent.getByText("Destino 1 · Padrão").waitFor();
      await independent
        .getByText(new URL(local.endpoint).origin, { exact: true })
        .waitFor();
      for (const [name, block] of [
        ["principal", kit.compact.bootstrap],
        ["independente", kit.compact.legacy],
      ] as const) {
        const field = panel.getByLabel("Bloco " + name, { exact: true });
        await field.waitFor();
        expect(
          await field.evaluate(
            (el) => el instanceof HTMLTextAreaElement && el.readOnly,
          ),
        ).toBe(true);
        expect(await field.inputValue()).toBe(block);
        expect(block.length).toBeLessThan(130);
        expect(block).toMatch(
          /^<script async src="http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/js\/(app|events)\.[a-f0-9]{12}\.js"><\/script>$/,
        );
        expect(block).not.toMatch(
          /anticlone|monitor|visita|principal|painel|bootstrap|runtime|legacy|observa/i,
        );
        await (name === "principal" ? primary : independent)
          .getByText(Buffer.byteLength(block) + " bytes")
          .waitFor();
        expect(block).not.toContain(admin.key);
        await field.press("Control+a");
        expect(
          await field.evaluate(
            (el) => (el as HTMLTextAreaElement).selectionEnd,
          ),
        ).toBe(block.length);
      }
      if (action === "Gerar kit") {
        await page
          .context()
          .grantPermissions(["clipboard-read", "clipboard-write"], {
            origin: admin.url,
          });
        const copy = panel.getByRole("button", {
          name: "Copiar independente",
          exact: true,
        });
        await enter(copy);
        await panel
          .getByText("Bloco independente copiado.", { exact: true })
          .waitFor();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
          kit.compact.legacy,
        );
        expect(await copy.evaluate((el) => document.activeElement === el)).toBe(
          true,
        );
      }
      if (action === "Atualizar kit") {
        await page.evaluate(() =>
          Object.defineProperty(navigator, "clipboard", {
            value: undefined,
            configurable: true,
          }),
        );
        await enter(
          panel.getByRole("button", { name: "Copiar principal", exact: true }),
        );
        await expect
          .poll(() =>
            panel.getByLabel("Bloco principal").evaluate((el) => {
              const field = el as HTMLTextAreaElement;
              return (
                document.activeElement === field &&
                field.selectionStart === 0 &&
                field.selectionEnd === field.value.length
              );
            }),
          )
          .toBe(true);
      }
      await checkWidth(action);
      expect(traffic).toEqual([]);
      if (action === "Gerar kit") continue;

      for (const origin of local.urls) {
        for (const path of ["/", "/vendas"]) {
          const tab = await browser.newPage({
            viewport: { width: 360, height: 740 },
          });
          tab.setDefaultTimeout(5000);
          const posts: string[] = [];
          tab.on("request", (req) => {
            if (req.method() === "POST") posts.push(req.url());
          });
          const manual = origin + path + "?mode=manual";
          await tab.goto(manual);
          expect(tab.url()).toBe(manual);
          expect(await tab.locator('script[type="module"]').count()).toBe(0);
          expect(posts).toEqual([]);
          const blocks = [
            ["runtime", kit.compact.bootstrap],
            ["legacy", kit.compact.legacy],
          ] as const;
          // On /vendas the independent script runs before the other script
          // has even been inserted, proving it can start on its own.
          const ordered = path === "/vendas" ? [...blocks].reverse() : blocks;
          for (const [source, block] of ordered) {
            const [response] = await Promise.all([
              tab.waitForResponse(
                (res) =>
                  res.request().method() === "POST" &&
                  res.url() ===
                    (source === "runtime"
                      ? local.alternateEndpoint
                      : local.endpoint),
              ),
              tab.evaluate((html) => {
                const template = document.createElement("template");
                template.innerHTML = html.trim();
                const module = template.content.querySelector("script[async]");
                if (
                  !module ||
                  template.content.childNodes.length !== 1 ||
                  !new URL(module.getAttribute("src")!).pathname.startsWith(
                    "/js/",
                  )
                )
                  throw Error("Bloco de módulo inválido");
                const script = document.createElement("script");
                script.async = true;
                script.src = module.getAttribute("src")!;
                document.body.append(script);
              }, block),
            ]);
            expect(response.ok()).toBe(true);
            expect(response.request().postDataJSON()).toMatchObject({
              source,
              installationId: local.id,
              origin,
            });
          }
          expect(posts, manual).toEqual(
            ordered.map(([source]) =>
              source === "runtime" ? local.alternateEndpoint : local.endpoint,
            ),
          );
          await tab.close();
        }
        await local.drain();
        const incidents = await db.query(
          "SELECT id FROM incidents WHERE project_id=$1",
          [local.project],
        );
        expect(incidents.rowCount).toBe(origin === local.urls[0] ? 0 : 1);
      }
    }
    expect(traffic).toEqual([]);
    const connection = await db.connect();
    try {
      const unavailable = await page.request.get(url);
      expect(unavailable.status()).toBe(503);
      expect(await unavailable.text()).not.toContain("<script");
    } finally {
      connection.release();
    }
    await db.query("SELECT 1");
    expect((await page.request.get(url)).status()).toBe(200);
  } finally {
    for (const close of cleanup) await close();
  }
}, 30000);
