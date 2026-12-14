import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import {
  createPage,
  listPages,
  PageConflictError,
  setPageArchived,
  setPagePaused,
  type Page,
} from "../apps/admin/pages.js";

async function fixture(
  run: (db: Pool, project: string, other: string, page: Page) => Promise<void>,
) {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const ids = [randomUUID(), randomUUID()];
  try {
    await db.query(
      `INSERT INTO public.projects(id,name,original_origin) VALUES
       ($1,'Pausa T5','http://127.0.0.1:5100'),
       ($2,'Pausa T5','http://127.0.0.1:5100')`,
      ids,
    );
    try {
      const page = await createPage(db, ids[0], { path: "/vendas" });
      if (!page) throw Error("Página local ausente");
      await run(db, ids[0], ids[1], page);
    } finally {
      await db.query(
        "DELETE FROM public.pages WHERE project_id IN ($1,$2)",
        ids,
      );
      await db.query("DELETE FROM public.projects WHERE id IN ($1,$2)", ids);
    }
    for (const id of ids) expect(await history(db, id)).toEqual([]);
  } finally {
    await db.end();
  }
}

async function history(db: Pool, project: string) {
  const result = await db.query(
    `SELECT project_id,page_id,revision,paused,changed_at
     FROM public.page_pause_history WHERE project_id=$1 ORDER BY changed_at,revision`,
    [project],
  );
  return result.rows;
}

test("T5 • pausa individual isola página irmã e projeto homônimo e registra apenas transições", async () => {
  await fixture(async (db, a, b, page) => {
    const sibling = await createPage(db, a, { path: "/" });
    const foreign = await createPage(db, b, { path: page.path });
    if (!sibling || !foreign) throw Error("Páginas ausentes");
    const { id, revision } = page;
    const input = { revision, paused: true };
    expect(await setPagePaused(db, b, id, input)).toBeNull();
    expect(await setPagePaused(db, a, randomUUID(), input)).toBeNull();
    expect(await setPagePaused(db, randomUUID(), id, input)).toBeNull();
    expect(
      await setPagePaused(db, a, id, { revision, paused: false }),
    ).toStrictEqual({ id, revision, paused: false });
    expect(await history(db, a)).toEqual([]);
    const paused = await setPagePaused(db, a, id, input);
    if (!paused) throw Error("Pausa não gravada");
    expect(paused).toStrictEqual({
      id,
      revision: expect.any(String),
      paused: true,
    });
    expect(paused.revision).not.toBe(revision);
    expect(await listPages(db, a)).toStrictEqual([
      sibling,
      { ...page, ...paused },
    ]);
    const changes = await history(db, a);
    expect(changes).toStrictEqual([
      {
        project_id: a,
        page_id: id,
        revision: paused.revision,
        paused: true,
        changed_at: expect.any(Date),
      },
    ]);
    expect(
      await setPagePaused(db, a, id, {
        revision: paused.revision,
        paused: true,
      }),
    ).toStrictEqual(paused);
    await expect(setPagePaused(db, a, id, input)).rejects.toThrow(
      PageConflictError,
    );
    await expect(
      setPagePaused(db, a, id, { revision, paused: false }),
    ).rejects.toThrow(PageConflictError);
    expect(await history(db, a)).toStrictEqual(changes);
    const resumed = await setPagePaused(db, a, id, {
      revision: paused.revision,
      paused: false,
    });
    if (!resumed) throw Error("Retomada não gravada");
    expect(resumed).toStrictEqual({
      id,
      revision: expect.any(String),
      paused: false,
    });
    expect(resumed.revision).not.toBe(paused.revision);
    expect(await listPages(db, a)).toStrictEqual([
      sibling,
      { ...page, revision: resumed.revision },
    ]);
    const after = await history(db, a);
    expect(after).toHaveLength(2);
    expect(after).toContainEqual(changes[0]);
    expect(after).toContainEqual({
      project_id: a,
      page_id: id,
      revision: resumed.revision,
      paused: false,
      changed_at: expect.any(Date),
    });
    expect(await listPages(db, b)).toStrictEqual([foreign]);
    expect(await history(db, b)).toEqual([]);
  });
});

test("T5 • duas pausas concorrentes na mesma revisão têm uma vencedora e uma única mudança", async () => {
  await fixture(async (db, a, _b, page) => {
    const input = { revision: page.revision, paused: true };
    const pause = () => setPagePaused(db, a, page.id, input);
    const results = await Promise.allSettled([pause(), pause()]);
    const [current] = (await listPages(db, a))!;
    expect(current.revision).not.toBe(page.revision);
    expect(current).toStrictEqual({
      ...page,
      revision: expect.any(String),
      paused: true,
    });
    expect(results).toContainEqual({
      status: "fulfilled",
      value: { id: page.id, revision: current.revision, paused: true },
    });
    expect(results).toContainEqual({
      status: "rejected",
      reason: expect.any(PageConflictError),
    });
    expect(await history(db, a)).toStrictEqual([
      {
        project_id: a,
        page_id: page.id,
        revision: current.revision,
        paused: true,
        changed_at: expect.any(Date),
      },
    ]);
  });
});

test("T5 • arquivo da página ou do projeto impede mudanças sem perder a pausa e o histórico", async () => {
  await fixture(async (db, a, _b, page) => {
    const paused = await setPagePaused(db, a, page.id, {
      revision: page.revision,
      paused: true,
    });
    if (!paused) throw Error("Pausa não gravada");
    const before = await history(db, a);
    const archived = await setPageArchived(db, a, page.id, {
      revision: paused.revision,
      archived: true,
    });
    if (!archived) throw Error("Página não arquivada");
    expect(
      await setPagePaused(db, a, page.id, {
        revision: archived.revision,
        paused: false,
      }),
    ).toBeNull();
    expect(await listPages(db, a)).toStrictEqual([
      { ...page, ...archived, paused: true },
    ]);
    const restored = await setPageArchived(db, a, page.id, {
      revision: archived.revision,
      archived: false,
    });
    if (!restored) throw Error("Página não restaurada");
    await db.query("UPDATE public.projects SET archived=true WHERE id=$1", [a]);
    expect(
      await setPagePaused(db, a, page.id, {
        revision: restored.revision,
        paused: false,
      }),
    ).toBeNull();
    expect(await listPages(db, a)).toStrictEqual([
      { ...page, ...restored, paused: true },
    ]);
    expect(await history(db, a)).toStrictEqual(before);
  });
});

test("T5 • entradas inválidas não alteram a página nem o histórico de pausa", async () => {
  await fixture(async (db, a, _b, page) => {
    const revision = page.revision;
    const valid = { revision, paused: true };
    for (const input of [
      null,
      [],
      {},
      { revision },
      { paused: true },
      Object.create(valid),
      { ...valid, revision: "inválida" },
      { ...valid, revision: [revision] },
      { ...valid, paused: "false" },
      { ...valid, paused: 0 },
      { ...valid, paused: null },
      { ...valid, archived: false },
    ])
      await expect(setPagePaused(db, a, page.id, input)).rejects.toThrow(
        TypeError,
      );
    expect(await listPages(db, a)).toStrictEqual([page]);
    expect(await history(db, a)).toEqual([]);
  });
});
