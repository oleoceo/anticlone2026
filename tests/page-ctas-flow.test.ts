import { randomUUID } from "node:crypto";
import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { closeResources } from "./close-resources.js";

test("T5 • CTAs por página preservam dois links após edição e recarga em 360 px", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const project = randomUUID();
  const id = randomUUID();
  const sibling = randomUUID();
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    await db.query(
      "INSERT INTO projects(id,name,original_origin) VALUES ($1,'CTAs T5','http://127.0.0.1:5010')",
      [project],
    );
    cleanup.unshift(() =>
      db.query("DELETE FROM projects WHERE id=$1", [project]),
    );
    await db.query(
      `INSERT INTO pages(id,project_id,path,name) VALUES
       ($1,$3,'/vendas','Oferta'),($2,$3,'/','Oferta')`,
      [id, sibling, project],
    );
    cleanup.unshift(() =>
      db.query("DELETE FROM pages WHERE project_id=$1", [project]),
    );
    const admin = await startAdmin(db, async () => ({
      sources: [],
      incidents: [],
    }));
    cleanup.unshift(() => admin.app.close());
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
    });
    page.setDefaultTimeout(5000);
    const url = admin.url + "/projects/" + project + "/pages/" + id + "/ctas";
    expect((await page.request.get(url)).status()).toBe(401);
    await page.goto(admin.url);
    await page.getByLabel("Chave local").fill(admin.key);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    async function openProject() {
      await page.locator(".dashboard .metrics").waitFor();
      await page
        .getByRole("navigation", { name: "Principal" })
        .getByRole("button", { name: "Meus projetos" })
        .click();
      await page.getByLabel("Buscar projetos").fill(project);
      await page
        .getByRole("region", { name: "Lista de projetos" })
        .getByRole("button")
        .filter({ hasText: project })
        .click();
      await page
        .getByRole("tab", { name: "Conversões", exact: true })
        .press("Enter");
    }
    const catalog = page.getByRole("region", { name: "Páginas originais" });
    const cards = catalog.getByRole("article");
    const target = cards.filter({ hasText: id });
    const other = cards.filter({ hasText: sibling });
    type CtaPath = "/checkout" | "/checkout/basico" | "/checkout/premium";
    type Cta = {
      id: string;
      revision: string;
      source: CtaPath;
      name: string;
      destination: string;
    };

    const button = (name: string) =>
      target.getByRole("button", { name, exact: true });
    const source = target.getByRole("combobox", {
      name: "Link da página",
      exact: true,
    });
    const name = target.getByLabel("Nome do CTA", { exact: true });
    const destination = target.getByRole("textbox", {
      name: "Destino oficial",
      exact: true,
    });
    const edit = button("Editar CTA");
    const writes: string[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST") writes.push(req.url());
    });

    async function checkWidth() {
      const overflow = await page.evaluate(
        () =>
          Math.max(
            document.body.scrollWidth,
            document.documentElement.scrollWidth,
          ) - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    }

    async function checkList(expected: Cta[]) {
      await expect.poll(() => edit.count()).toBe(expected.length);
      await expect.poll(() => name.inputValue()).toBe("");
      for (const item of expected) {
        await expect.poll(() => target.innerText()).toContain(item.name);
      }
      expect(
        await other.getByRole("button", { name: "Editar CTA" }).count(),
      ).toBe(0);
      await checkWidth();
    }

    async function openList(expected: Cta[]) {
      await openProject();
      await catalog
        .getByRole("button", { name: "Ver páginas", exact: true })
        .press("Enter");
      await other
        .getByRole("button", { name: "Ver CTAs", exact: true })
        .waitFor();
      const [response] = await Promise.all([
        page.waitForResponse(
          (res) => res.url() === url && res.request().method() === "GET",
        ),
        button("Ver CTAs").press("Enter"),
      ]);
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual(expected);
      await checkList(expected);
    }

    async function save(
      input: Omit<Cta, "id" | "revision">,
      previous?: Cta,
    ): Promise<Cta> {
      if (!previous) await source.selectOption(input.source);
      await name.fill(input.name);
      await destination.fill(input.destination);
      await checkWidth();
      const [response] = await Promise.all([
        page.waitForResponse(
          (res) => res.url() === url && res.request().method() === "POST",
        ),
        button("Salvar CTA").press("Enter"),
      ]);
      expect(response.status()).toBe(200);
      expect(response.request().postDataJSON()).toStrictEqual({
        ...input,
        revision: previous?.revision ?? null,
      });
      const saved: Cta = await response.json();
      expect(saved).toEqual({
        ...input,
        id: previous?.id ?? expect.any(String),
        revision: expect.any(String),
      });
      expect(saved.revision).not.toBe(previous?.revision);
      return saved;
    }

    await openList([]);
    expect((await page.request.get(url + "?extra=1")).status()).toBe(400);
    expect(
      (
        await page.request.post(url, {
          headers: { Origin: admin.url },
          data: {},
        })
      ).status(),
    ).toBe(403);
    // Inserção inversa à ordenação por source exigida no GET.
    const premium = await save({
      source: "/checkout/premium",
      name: "Oferta premium",
      destination: "/checkout",
    });
    await checkList([premium]);
    const basic = await save({
      source: "/checkout/basico",
      name: "Oferta básica",
      destination: "/checkout",
    });
    expect(basic.id).not.toBe(premium.id);
    const ordered = [basic, premium];
    await checkList(ordered);

    await edit.first().press("Enter");
    await expect.poll(() => name.inputValue()).not.toBe("");
    const path = await source.inputValue();
    const previous = ordered.find((item) => item.source === path);
    if (!previous) throw Error("Link do CTA não reconhecido");
    expect(await name.inputValue()).toBe(previous.name);
    expect(await destination.inputValue()).toBe(
      "http://127.0.0.1:5010" + previous.destination,
    );
    const updated = await save(
      {
        source: previous.source,
        name: "Plano atualizado",
        destination: "/oferta/anual",
      },
      previous,
    );
    const expected = ordered.map((item) =>
      item.id === previous.id ? updated : item,
    );
    await checkList(expected);
    expect(await target.innerText()).not.toContain(previous.name);

    await page.reload();
    await openList(expected);
    expect(writes).toEqual([url, url, url]);
    await catalog
      .getByRole("button", { name: "Ver conversões" })
      .press("Enter");
    const picker = catalog.getByRole("combobox", {
      name: "Página original",
      exact: true,
    });
    await picker.waitFor();
    expect(await picker.inputValue()).toBe("");
    expect(await catalog.getByRole("article").count()).toBe(0);
    await picker.selectOption(id);
    await checkList(expected);
    await name.fill("Rascunho de vendas");
    await picker.selectOption(sibling);
    await other.getByText("Nenhum CTA cadastrado.").waitFor();
    expect(
      await other.getByLabel("Nome do CTA", { exact: true }).inputValue(),
    ).toBe("");
    await other.getByLabel("Nome do CTA", { exact: true }).fill("Outra oferta");
    await picker.selectOption(id);
    expect(await name.inputValue()).toBe("Rascunho de vendas");
    await checkWidth();
    await catalog
      .getByRole("button", { name: "Gerenciar páginas" })
      .press("Enter");
    expect(await name.inputValue()).toBe("Rascunho de vendas");
    expect(
      await other.getByLabel("Nome do CTA", { exact: true }).inputValue(),
    ).toBe("Outra oferta");
    expect(writes).toEqual([url, url, url]);
    await source.selectOption(basic.source);
    await name.fill("Rascunho duplicado");
    await destination.fill("http://127.0.0.1:5011/oferta/errada");
    expect(await button("Salvar CTA").isDisabled()).toBe(true);
    await destination.fill("/oferta/nova");
    const [conflict] = await Promise.all([
      page.waitForResponse(
        (r) => r.url() === url && r.request().method() === "POST",
      ),
      button("Salvar CTA").press("Enter"),
    ]);
    expect(conflict.status()).toBe(409);
    await target.getByText(/Conflito detectado/).waitFor();
    expect(await name.inputValue()).toBe("Rascunho duplicado");
    expect(await button("Salvar CTA").isDisabled()).toBe(true);
    await button("Recarregar CTAs").press("Enter");
    await checkList(expected);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
