import { chromium, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";

test("T4 • destinos HTTPS e rascunhos isolados por instalação em 360 px", async () => {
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
    const installations = page.getByRole("region", {
      name: "Instalações do projeto",
    });
    const base = admin.url + "/projects/" + local.project + "/installations";
    async function open(id: string) {
      const plan = installations
        .locator(":scope > article")
        .filter({ hasText: id })
        .getByRole("region", { name: "Homologação HTTPS" });
      const url = base + "/" + id + "/endpoints/https-plan";
      const first = plan.getByLabel("Endereço HTTPS 1");
      const second = plan.getByLabel("Endereço HTTPS 2");
      const summary = plan.getByRole("group", {
        name: "Destinos HTTPS salvos",
      });
      async function submit(name: string, method: "GET" | "POST") {
        const [response] = await Promise.all([
          page.waitForResponse(url),
          enter(plan.getByRole("button", { name, exact: true })),
        ]);
        expect(response.request().method()).toBe(method);
        expect(response.status()).toBe(200);
        return response.json();
      }
      expect(await submit("Configurar endereços", "GET")).toMatchObject({
        revision: null,
        first: "",
        second: "",
      });
      await plan.getByText("Nenhum endereço cadastrado.").waitFor();
      expect(await first.inputValue()).toBe("");
      expect(await second.inputValue()).toBe("");
      expect(await summary.count()).toBe(0);
      return {
        first,
        async save(host: string) {
          const values = {
            first: "https://" + host + "/main",
            second: "https://" + host + "/extra",
          };
          await first.fill(values.first);
          await second.fill(values.second);
          await plan
            .getByLabel("Distribuição dos scripts")
            .selectOption("individual");
          await plan.getByLabel("Destino do independente").selectOption("2");
          const saved = await submit("Salvar endereços", "POST");
          expect(saved).toMatchObject({
            ...values,
            main: 1,
            extra: 2,
            shared: false,
            revision: expect.any(String),
          });
          await plan.getByText(/Cadastro salvo/).waitFor();
          return saved;
        },
        async reload() {
          const result = await submit("Recarregar cadastro", "GET");
          await plan.getByText(/Cadastro salvo/).waitFor();
          return result;
        },
        async check(
          saved: { first: string; second: string },
          draft = saved.first,
        ) {
          expect(await first.inputValue()).toBe(draft);
          expect(await second.inputValue()).toBe(saved.second);
          await summary
            .getByText("Ativação pendente", { exact: true })
            .waitFor();
          await summary
            .getByText(
              "Defina o destino da página em Proteção e o de cada CTA em Conversões.",
            )
            .waitFor();
          await summary
            .getByText(
              "distribuir os scripts, habilitar o recebimento de eventos e testar em um site autorizado.",
            )
            .waitFor();
          expect(await summary.locator("a, [role='link']").count()).toBe(0);
          await summary
            .getByText("Os destinos salvos têm a mesma origem.")
            .waitFor();
          expect(await summary.locator("dd").allTextContents()).toEqual([
            saved.first,
            saved.second,
          ]);
          await plan
            .getByText(
              draft === saved.first
                ? /Cadastro salvo/
                : /Alterações ainda não salvas/,
            )
            .waitFor();
        },
      };
    }

    const a = await open(local.id);
    const savedA = await a.save("alpha.example.test");
    const draftA = "https://draft-a.example.test/main";
    await a.first.fill(draftA);
    await a.check(savedA, draftA);

    await enter(installations.getByRole("button", { name: "Nova instalação" }));
    await installations.getByLabel("Nome da instalação").fill("Instalação B");
    const [created] = await Promise.all([
      page.waitForResponse(
        (r) => r.url() === base && r.request().method() === "POST",
      ),
      enter(installations.getByRole("button", { name: "Criar instalação" })),
    ]);
    expect(created.ok()).toBe(true);
    const { id } = await created.json();
    expect(id).not.toBe(local.id);
    const b = await open(id);
    await a.check(savedA, draftA);
    const savedB = await b.save("beta.example.test");
    expect(savedB.revision).not.toBe(savedA.revision);
    await b.check(savedB);
    await b.first.fill("https://draft-b.example.test/main");
    expect(await b.reload()).toEqual(savedB);
    await b.check(savedB);
    await a.check(savedA, draftA);
    expect(await a.reload()).toEqual(savedA);
    await a.check(savedA);
    await b.check(savedB);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
    expect(external).toEqual([]);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
