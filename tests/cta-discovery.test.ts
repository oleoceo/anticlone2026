import { recordServedPage } from "../apps/lab/discovery.js";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { readCtaDiscovery } from "../apps/admin/cta-discovery.js";
import { listPageCtas, savePageCta } from "../apps/admin/page-ctas.js";
import { createPage, listPages } from "../apps/admin/pages.js";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";

test("T5 • apenas o original reconhece os links da página sem alterar os CTAs cadastrados", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const [original, copy] = local.urls;
    const other = randomUUID();
    await db.query(
      "INSERT INTO public.projects(id,original_origin) VALUES ($1,$2)",
      [other, original],
    );
    const foreign = await createPage(db, other, { path: "/vendas" });
    const root = await createPage(db, local.project, { path: "/" });
    if (!foreign || !root) throw Error("Páginas sintéticas ausentes");
    const manual = await savePageCta(db, local.project, root.id, {
      source: "/checkout",
      name: "Oferta manual",
      destination: "/checkout/premium",
      revision: null,
    });
    if (!manual) throw Error("CTA manual ausente");

    const empty = { checkedAt: null, links: [] };
    const recognized = {
      checkedAt: expect.stringMatching(
        /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/,
      ),
      links: [
        { source: "/checkout", count: 1 },
        { source: "/checkout/basico", count: 1 },
        { source: "/checkout/premium", count: 1 },
      ],
    };
    const read = (id: string) => readCtaDiscovery(db, local.project, id);
    const pages = () => listPages(db, local.project);
    async function visit(origin: string, path: string) {
      const response = await fetch(origin + path + "?mode=manual", {
        redirect: "error",
      });
      expect(response.status).toBe(200);
      const html = await response.text();
      for (const { source } of recognized.links)
        expect(html).toContain('href="' + source + '"');
    }

    expect(await read(randomUUID())).toBeNull();
    expect(await read(foreign.id)).toBeNull();
    expect(await read(root.id)).toStrictEqual(empty);
    await visit(copy, "/vendas");
    await visit(copy, "/");
    expect(await pages()).toStrictEqual([root]);
    expect(await read(root.id)).toStrictEqual(empty);

    // O catálogo e o reconhecimento são gravados em onResponse.
    await visit(original, "/vendas");
    const salesPage = async () =>
      (await pages())?.find((page) => page.path === "/vendas");
    await expect.poll(salesPage).toBeDefined();
    const sales = await salesPage();
    if (!sales) throw Error("Página de vendas ausente");
    await expect.poll(() => read(sales.id)).toStrictEqual(recognized);
    const before = await read(sales.id);
    expect(await read(root.id)).toStrictEqual(empty);
    expect(await readCtaDiscovery(db, other, sales.id)).toBeNull();
    expect(await readCtaDiscovery(db, other, foreign.id)).toStrictEqual(empty);
    expect(await listPageCtas(db, local.project, sales.id)).toStrictEqual([]);

    await visit(original, "/");
    await expect.poll(() => read(root.id)).toStrictEqual(recognized);
    await recordServedPage(
      db,
      local.id,
      original,
      "/vendas",
      new Date(1),
      [4, 0, 0],
    );
    expect(await read(sales.id)).toStrictEqual(before);
    await recordServedPage(
      db,
      local.id,
      original,
      "/vendas",
      new Date(Date.now() + 60000),
      [-1],
    );
    expect(await read(sales.id)).toStrictEqual(empty);
    expect(await listPageCtas(db, local.project, root.id)).toStrictEqual([
      manual,
    ]);
    expect(await listPageCtas(db, local.project, sales.id)).toStrictEqual([]);
    expect(await listPageCtas(db, other, foreign.id)).toStrictEqual([]);
    expect(await readCtaDiscovery(db, other, foreign.id)).toStrictEqual(empty);
  } finally {
    await closeResources(cleanup);
  }
}, 15000);
