import { chromium, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import type { HttpsPlan } from "../apps/admin/https-plan.js";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";

test("T4 • conflito HTTPS exige decisão explícita em 360 px", async () => {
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
    });
    page.setDefaultTimeout(5000);
    const external: string[] = [];
    await page.route("**/*", (route) => {
      if (new URL(route.request().url()).origin === new URL(admin.url).origin)
        return route.continue();
      external.push(route.request().url());
      return route.abort();
    });
    async function enter(target: Locator) {
      await target.waitFor();
      await expect.poll(() => target.isEnabled()).toBe(true);
      await target.press("Enter");
    }
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await enter(page.getByRole("button", { name: "Entrar" }));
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
    await enter(page.getByRole("tab", { name: "Instalação", exact: true }));
    const url =
      admin.url +
      "/projects/" +
      local.project +
      "/installations/" +
      local.id +
      "/endpoints/https-plan";
    const plan = page.getByRole("region", { name: "Homologação HTTPS" });
    const first = plan.getByLabel("Endereço HTTPS 1");
    const second = plan.getByLabel("Endereço HTTPS 2");
    const mode = plan.getByLabel("Distribuição dos scripts");
    const summary = plan.getByRole("group", { name: "Destinos HTTPS salvos" });
    const conflict = plan.getByRole("group", {
      name: "Conflito de endereços HTTPS",
    });
    const save = plan.getByRole("button", {
      name: "Salvar endereços",
      exact: true,
    });
    async function checkFocus(target: Locator) {
      await expect
        .poll(() => target.evaluate((el) => el === document.activeElement))
        .toBe(true);
    }
    async function checkConflict() {
      await checkFocus(conflict.getByRole("heading"));
      expect(await plan.locator("a, [role='link']").count()).toBe(0);
      expect(await save.isDisabled()).toBe(true);
    }
    const calls: string[] = [];
    page.on("request", (req) => {
      if (req.url() === url) calls.push(req.method());
    });
    const response = (method: string) =>
      page.waitForResponse(
        (r) => r.url() === url && r.request().method() === method,
      );

    // Independent cookie jar. These writes never count as editor requests.
    const other = await browser.newPage();
    other.setDefaultTimeout(5000);
    await other.goto(admin.url);
    await other.getByLabel("Chave local").fill(admin.key);
    await enter(other.getByRole("button", { name: "Entrar" }));
    await other.getByRole("navigation", { name: "Principal" }).waitFor();
    const report = await other.request.get(admin.url + "/report");
    expect(report.status()).toBe(200);
    const headers = {
      Origin: admin.url,
      "X-CSRF-Token": (await report.json()).csrf,
    };
    await enter(plan.getByRole("button", { name: "Configurar endereços" }));
    await plan.getByText("Nenhum endereço cadastrado.").waitFor();
    expect(calls).toEqual(["GET"]);
    const draft = {
      first: "https://draft.example.test/main",
      second: "https://draft.example.test/extra",
      shared: false,
      main: 1,
      extra: 2,
    };
    async function checkDraft() {
      expect(await first.inputValue()).toBe(draft.first);
      expect(await second.inputValue()).toBe(draft.second);
      expect(await mode.inputValue()).toBe("individual");
      expect(await plan.getByLabel("Destino do principal").inputValue()).toBe(
        "1",
      );
      expect(
        await plan.getByLabel("Destino do independente").inputValue(),
      ).toBe("2");
    }
    let failNextRead = true;
    await page.route(url, (route) => {
      if (failNextRead && route.request().method() === "GET") {
        failNextRead = false;
        return route.fulfill({ status: 503, json: {} });
      }
      return route.fallback();
    });
    let revision: string | null = null;
    for (const [host, choice] of [
      ["alpha", "Usar versão salva"],
      ["beta", "Manter meu rascunho"],
      ["gamma", "Manter meu rascunho"],
    ] as const) {
      calls.length = 0;
      // After keeping a draft, another editor can win again before we save.
      if (host === "gamma") await checkDraft();
      else {
        await first.fill(draft.first);
        await second.fill(draft.second);
        await mode.selectOption("individual");
        await plan.getByLabel("Destino do principal").selectOption("1");
        await plan.getByLabel("Destino do independente").selectOption("2");
      }
      const competing = {
        first: "https://" + host + ".example.test/one",
        second: "https://" + host + ".example.test/two",
        shared: true,
        main: 2,
        extra: 2,
        revision,
      };
      const write = await other.request.post(url, { headers, data: competing });
      expect(write.status()).toBe(200);
      const current: HttpsPlan = await write.json();
      expect(current).toEqual({ ...competing, revision: expect.any(String) });
      expect(current.revision).not.toBe(revision);
      const [rejected, initialRead] = await Promise.all([
        response("POST"),
        response("GET"),
        enter(save),
      ]);
      expect(rejected.status()).toBe(409);
      expect(rejected.request().postDataJSON()).toEqual({ ...draft, revision });
      let read = initialRead;
      const expectedCalls = ["POST", "GET"];
      if (revision === null) {
        expect(initialRead.status()).toBe(503);
        const retry = conflict.getByRole("button", {
          name: "Consultar novamente",
        });
        await retry.waitFor();
        await expect.poll(() => retry.isEnabled()).toBe(true);
        await checkConflict();
        expect(await conflict.getByRole("button").count()).toBe(1);
        await checkDraft();
        await first.press("Enter");
        await checkDraft();
        expect(await retry.isEnabled()).toBe(true);
        expect(calls).toEqual(expectedCalls);
        [read] = await Promise.all([response("GET"), enter(retry)]);
        expectedCalls.push("GET");
      }
      expect(read.status()).toBe(200);
      expect(await read.json()).toEqual(current);
      await conflict.waitFor();
      const button = conflict.getByRole("button", {
        name: choice,
        exact: true,
      });
      for (const name of ["Usar versão salva", "Manter meu rascunho"]) {
        const option = conflict.getByRole("button", { name, exact: true });
        await option.waitFor();
        await expect.poll(() => option.isEnabled()).toBe(true);
      }
      expect(calls).toEqual(expectedCalls);
      await checkConflict();
      expect(await conflict.locator("dd").allTextContents()).toEqual([
        current.first,
        current.second,
      ]);
      await checkDraft();
      expect(await summary.locator("dd").allTextContents()).toEqual([
        current.second,
        current.second,
      ]);
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      ).toBe(true);
      await enter(button);
      await conflict.waitFor({ state: "hidden" });
      await checkFocus(first);
      revision = current.revision;
      if (choice === "Usar versão salva") {
        expect(await first.inputValue()).toBe(current.first);
        expect(await second.inputValue()).toBe(current.second);
        expect(await mode.inputValue()).toBe("shared");
        expect(
          await plan.getByLabel("Destino compartilhado").inputValue(),
        ).toBe("2");
        expect(await save.isDisabled()).toBe(true);
      } else {
        await checkDraft();
        await expect.poll(() => save.isEnabled()).toBe(true);
      }
      expect(await summary.locator("dd").allTextContents()).toEqual([
        current.second,
        current.second,
      ]);
      expect(await (await other.request.get(url)).json()).toEqual(current);
      expect(calls).toEqual(expectedCalls);
    }

    const [saved] = await Promise.all([response("POST"), enter(save)]);
    expect(saved.status()).toBe(200);
    expect(saved.request().postDataJSON()).toEqual({ ...draft, revision });
    const final = await saved.json();
    expect(final).toEqual({ ...draft, revision: expect.any(String) });
    expect(final.revision).not.toBe(revision);
    await plan.getByText(/Cadastro salvo/).waitFor();
    expect(await summary.locator("dd").allTextContents()).toEqual([
      draft.first,
      draft.second,
    ]);
    expect(await (await other.request.get(url)).json()).toEqual(final);
    expect(calls).toEqual(["POST", "GET", "POST"]);
    // The installation still exists, but its saved plan disappeared after our read.
    calls.length = 0;
    const pending = "https://pending.example.test/main";
    await first.fill(pending);
    const removed = await db.query(
      "DELETE FROM public.installation_https WHERE project_id=$1 AND installation_id=$2 AND revision=$3",
      [local.project, local.id, final.revision],
    );
    expect(removed.rowCount).toBe(1);
    const [stale, missing] = await Promise.all([
      response("POST"),
      response("GET"),
      enter(save),
    ]);
    expect(stale.status()).toBe(409);
    expect(stale.request().postDataJSON()).toEqual({
      ...final,
      first: pending,
    });
    expect(missing.status()).toBe(200);
    const empty = {
      first: "",
      second: "",
      shared: true,
      main: 1,
      extra: 1,
      revision: null,
    };
    expect(await missing.json()).toEqual(empty);
    await conflict
      .getByText("Não há mais cadastro salvo.", { exact: true })
      .waitFor();
    await checkConflict();
    expect(await first.inputValue()).toBe(pending);
    expect(await second.inputValue()).toBe(draft.second);
    await enter(
      conflict.getByRole("button", { name: "Usar versão salva", exact: true }),
    );
    await conflict.waitFor({ state: "hidden" });
    await checkFocus(first);
    await plan.getByText("Nenhum endereço cadastrado.").waitFor();
    expect(await first.inputValue()).toBe("");
    expect(await second.inputValue()).toBe("");
    expect(await mode.inputValue()).toBe("shared");
    expect(await plan.getByLabel("Destino compartilhado").inputValue()).toBe(
      "1",
    );
    expect(await save.isDisabled()).toBe(true);
    expect(await summary.count()).toBe(0);
    expect(await (await other.request.get(url)).json()).toEqual(empty);
    expect(calls).toEqual(["POST", "GET"]);
    expect(external).toEqual([]);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
