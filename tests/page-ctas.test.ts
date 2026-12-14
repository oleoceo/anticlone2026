import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import {
  CtaConflictError,
  listPageCtas as list,
  savePageCta as save,
} from "../apps/admin/page-ctas.js";

const input = {
  source: "/checkout",
  name: "Plano básico",
  destination: "/checkout/basico",
  revision: null,
} as const;

async function revisions(db: Pool, id: string) {
  const { rows } = await db.query<{ revision: string }>(
    "SELECT revision FROM public.cta_history WHERE cta_id=$1 ORDER BY seq",
    [id],
  );
  return rows.map((row) => row.revision);
}

async function fixture(
  run: (
    db: Pool,
    ids: {
      a: string;
      b: string;
      external: string;
      page: string;
      sibling: string;
      foreign: string;
      outside: string;
    },
  ) => Promise<void>,
) {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const a = randomUUID(),
    b = randomUUID(),
    external = randomUUID();
  const page = randomUUID(),
    sibling = randomUUID(),
    foreign = randomUUID(),
    outside = randomUUID();
  const projects = [a, b, external];
  try {
    await db.query(
      `INSERT INTO public.projects(id,name,original_origin) VALUES
       ($1,'CTA T5','http://127.0.0.1:5100'),($2,'CTA T5','http://127.0.0.1:5100'),
       ($3,'CTA T5','https://externo.test')`,
      projects,
    );
    try {
      await db.query(
        `INSERT INTO public.pages(id,project_id,path) VALUES
         ($1,$5,'/'),($2,$5,'/vendas'),($3,$6,'/'),($4,$7,'/')`,
        [page, sibling, foreign, outside, ...projects],
      );
      await run(db, { a, b, external, page, sibling, foreign, outside });
    } finally {
      await db.query(
        "DELETE FROM public.pages WHERE project_id=ANY($1::uuid[])",
        [projects],
      );
      await db.query("DELETE FROM public.projects WHERE id=ANY($1::uuid[])", [
        projects,
      ]);
    }
  } finally {
    await db.end();
  }
}

test("T5 • lista por caminho, apara o nome e mantém a revisão individual sem mudanças", async () => {
  await fixture(async (db, { a, page }) => {
    expect(await list(db, a, page)).toStrictEqual([]);
    const premium = await save(db, a, page, {
      ...input,
      source: "/checkout/premium",
      name: "P",
    });
    const basic = await save(db, a, page, {
      ...input,
      source: "/checkout/basico",
      destination: "/checkout",
      name: "B".repeat(80),
    });
    const root = await save(db, a, page, {
      ...input,
      name: "  Plano básico  ",
    });
    if (!root || !basic || !premium) throw Error("Cadastro de CTA ausente");
    expect(root).toStrictEqual({
      ...input,
      id: expect.any(String),
      revision: expect.any(String),
    });
    expect(basic.name).toBe("B".repeat(80));
    expect(premium.name).toBe("P");
    expect(new Set([root.id, basic.id, premium.id]).size).toBe(3);
    expect(await list(db, a, page)).toStrictEqual([root, basic, premium]);
    const edit = { ...input, revision: root.revision };
    expect(
      await save(db, a, page, { ...edit, name: " Plano básico " }),
    ).toStrictEqual(root);
    const changed = await save(db, a, page, {
      ...edit,
      name: "Plano premium",
      destination: "/checkout/premium",
    });
    if (!changed) throw Error("CTA não atualizado");
    expect(changed).toStrictEqual({
      ...root,
      revision: expect.any(String),
      name: "Plano premium",
      destination: "/checkout/premium",
    });
    expect(changed.revision).not.toBe(root.revision);
    await expect(save(db, a, page, edit)).rejects.toThrow(CtaConflictError);
    expect(await list(db, a, page)).toStrictEqual([changed, basic, premium]);
    expect(await revisions(db, root.id)).toEqual([
      root.revision,
      changed.revision,
    ]);
  });
});

test("T5 • duas criações e duas edições concorrentes têm uma vencedora por revisão", async () => {
  await fixture(async (db, { a, page }) => {
    let revision: string | null = null;
    for (const stage of ["criação", "edição"]) {
      const candidates = ["A", "B"].map((suffix) => ({
        ...input,
        revision,
        name: stage + suffix,
      }));
      const results = await Promise.allSettled(
        candidates.map((candidate) => save(db, a, page, candidate)),
      );
      const winner = results.findIndex((r) => r.status === "fulfilled");
      expect(winner).toBeGreaterThanOrEqual(0);
      expect(results[1 - winner]).toMatchObject({
        status: "rejected",
        reason: expect.any(CtaConflictError),
      });
      const rows = await list(db, a, page);
      expect(rows).toHaveLength(1);
      const current = rows![0];
      expect(current).toStrictEqual({
        ...candidates[winner],
        id: expect.any(String),
        revision: expect.any(String),
      });
      expect(current.revision).not.toBe(revision);
      expect(results[winner]).toStrictEqual({
        status: "fulfilled",
        value: current,
      });
      revision = current.revision;
    }
  });
});

test("T5 • isola páginas e homônimos, preserva leitura no arquivo e remove só os CTAs do alvo", async () => {
  await fixture(
    async (db, { a, b, external, page, sibling, foreign, outside }) => {
      for (const [projectId, pageId] of [
        [a, foreign],
        [b, page],
        [external, outside],
        [a, randomUUID()],
        [randomUUID(), page],
      ]) {
        expect(await list(db, projectId, pageId)).toBeNull();
        expect(await save(db, projectId, pageId, input)).toBeNull();
      }
      const target = await save(db, a, page, input);
      const sister = await save(db, a, sibling, { ...input, name: "Irmã" });
      const other = await save(db, b, foreign, { ...input, name: "Outro" });
      if (!target || !sister || !other) throw Error("CTA ausente");
      expect(new Set([target.id, sister.id, other.id]).size).toBe(3);
      await expect(
        save(db, a, sibling, { ...input, revision: target.revision }),
      ).rejects.toThrow(CtaConflictError);
      await db.query("UPDATE public.pages SET archived=true WHERE id=$1", [
        page,
      ]);
      await db.query("UPDATE public.projects SET archived=true WHERE id=$1", [
        b,
      ]);
      for (const [projectId, pageId, cta] of [
        [a, page, target],
        [b, foreign, other],
      ] as const) {
        expect(
          await save(db, projectId, pageId, {
            ...input,
            name: "Alterado",
            revision: cta.revision,
          }),
        ).toBeNull();
        expect(
          await save(db, projectId, pageId, {
            ...input,
            source: "/checkout/premium",
          }),
        ).toBeNull();
        expect(await list(db, projectId, pageId)).toStrictEqual([cta]);
      }
      expect(await revisions(db, target.id)).toEqual([target.revision]);
      await db.query("DELETE FROM public.pages WHERE project_id=$1 AND id=$2", [
        a,
        page,
      ]);
      expect(await list(db, a, page)).toBeNull();
      expect(
        (
          await db.query("SELECT id FROM public.page_ctas WHERE id=$1", [
            target.id,
          ])
        ).rows,
      ).toEqual([]);
      expect(await revisions(db, target.id)).toEqual([]);
      expect(await revisions(db, sister.id)).toEqual([sister.revision]);
      expect(await revisions(db, other.id)).toEqual([other.revision]);
      expect(await list(db, a, sibling)).toStrictEqual([sister]);
      expect(await list(db, b, foreign)).toStrictEqual([other]);
    },
  );
});

test("T5 • rejeita nomes, caminhos e revisões inválidos sem criar CTA", async () => {
  await fixture(async (db, { a, page }) => {
    for (const bad of [
      null,
      [],
      {},
      { ...input, name: "  " },
      { ...input, name: "a".repeat(81) },
      { ...input, name: 42 },
      { ...input, revision: "inválida" },
      { ...input, revision: 1 },
      { ...input, extra: true },
      {
        source: input.source,
        name: input.name,
        destination: input.destination,
      },
    ])
      await expect(save(db, a, page, bad)).rejects.toThrow(TypeError);
    for (const field of ["source", "destination"]) {
      for (const value of [
        null,
        "/",
        "/vendas",
        "/checkout/",
        "/checkout?x=1",
        "https://externo.test/checkout",
      ]) {
        await expect(
          save(db, a, page, { ...input, [field]: value }),
        ).rejects.toThrow(TypeError);
      }
    }
    expect(await list(db, a, page)).toStrictEqual([]);
  });
});

test("T5 • uma associação sem histórico não pode ser confundida com link novo", async () => {
  await fixture(async (db, { a, page }) => {
    await db.query(
      "INSERT INTO page_ctas(project_id,page_id,source) VALUES ($1,$2,$3)",
      [a, page, input.source],
    );
    await expect(list(db, a, page)).rejects.toThrow(
      "Histórico de CTA indisponível",
    );
    await expect(save(db, a, page, input)).rejects.toThrow(
      "Histórico de CTA indisponível",
    );
  });
});
