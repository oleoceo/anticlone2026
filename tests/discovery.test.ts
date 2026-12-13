import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { createPage, listPages, setPageArchived } from "../apps/admin/pages.js";
import { recordServedPage } from "../apps/lab/discovery.js";

const origin = "http://127.0.0.1:65535";

test("T4 • descoberta preserva histórico durante o arquivo da página", async () => {
  await withProjects(async (db, project, installation) => {
    const visit = (ms: number) =>
      recordServedPage(db, installation, origin, "/", new Date(ms));
    expect(await visit(2000)).toBe(true);
    expect(await visit(3000)).toBe(true);
    const [page] = (await listPages(db, project))!;
    const archived = await setPageArchived(db, project, page.id, {
      revision: page.revision,
      archived: true,
    });
    expect(await visit(1000)).toBe(false);
    expect(await visit(4000)).toBe(false);
    expect(await listPages(db, project)).toEqual([{ ...page, ...archived }]);
    const restored = await setPageArchived(db, project, page.id, {
      revision: archived?.revision,
      archived: false,
    });
    expect(await listPages(db, project)).toEqual([{ ...page, ...restored }]);
    expect(await visit(5000)).toBe(true);
    expect(await listPages(db, project)).toEqual([
      {
        ...page,
        ...restored,
        served: {
          first: new Date(2000).toISOString(),
          last: new Date(5000).toISOString(),
        },
      },
    ]);
  });
});

async function withProjects(
  run: (db: Pool, project: string, installation: string) => Promise<void>,
) {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL obrigatória");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const project = randomUUID();
  const other = randomUUID();
  const installation = randomUUID();
  try {
    await db.query(
      "INSERT INTO public.projects (id, original_origin) VALUES ($1,$3), ($2,$3)",
      [project, other, origin],
    );
    await db.query(
      "INSERT INTO public.installations (id, project_id) VALUES ($1,$2)",
      [installation, project],
    );
    await run(db, project, installation);
    const isolated = await db.query(
      "SELECT id FROM public.pages WHERE project_id = $1",
      [other],
    );
    expect(isolated.rows).toEqual([]);
  } finally {
    try {
      await db.query("DELETE FROM public.pages WHERE project_id IN ($1,$2)", [
        project,
        other,
      ]);
      await db.query("DELETE FROM public.installations WHERE id = $1", [
        installation,
      ]);
      await db.query("DELETE FROM public.projects WHERE id IN ($1,$2)", [
        project,
        other,
      ]);
    } finally {
      await db.end();
    }
  }
}

test("T4 • descoberta exige instalação, rota e origem canônica do projeto ativo", async () => {
  await withProjects(async (db, project, installation) => {
    for (const id of ["inválido", randomUUID(), project])
      expect(await recordServedPage(db, id, origin, "/")).toBe(false);
    for (const path of ["//", "/vendas/", "/Vendas", "/?x", "/outra"])
      expect(await recordServedPage(db, installation, origin, path)).toBe(
        false,
      );

    const valid = "http://127.0.0.1:1";
    expect(await recordServedPage(db, installation, valid, "/")).toBe(false);
    for (const candidate of [
      "http://localhost:1",
      "https://127.0.0.1:1",
      "http://127.0.0.1",
      "http://127.0.0.1:0",
      "http://127.0.0.1:01",
      "http://127.0.0.1:80",
      "http://127.0.0.1:65536",
      valid + "/",
      valid + "?x",
    ]) {
      await db.query(
        "UPDATE public.projects SET original_origin=$2 WHERE id=$1",
        [project, candidate],
      );
      expect(await recordServedPage(db, installation, candidate, "/")).toBe(
        false,
      );
    }
    await db.query(
      "UPDATE public.projects SET original_origin=$2, archived=true WHERE id=$1",
      [project, valid],
    );
    expect(await recordServedPage(db, installation, valid, "/")).toBe(false);
    expect(
      (
        await db.query("SELECT id FROM public.pages WHERE project_id=$1", [
          project,
        ])
      ).rows,
    ).toEqual([]);
    await db.query("UPDATE public.projects SET archived=false WHERE id=$1", [
      project,
    ]);
    expect(await recordServedPage(db, installation, valid, "/")).toBe(true);
  });
});

test("T4 • descoberta preserva página manual e extremos das visitas", async () => {
  await withProjects(async (db, project, installation) => {
    const manual = await createPage(db, project, { path: "/" });
    expect(manual).not.toBeNull();
    expect(await recordServedPage(db, installation, origin, "/")).toBe(true);
    const first = await db.query(
      `SELECT id, first_served_at = last_served_at AS same
       FROM public.pages WHERE project_id=$1`,
      [project],
    );
    expect(first.rows).toEqual([{ id: manual?.id, same: true }]);
    await db.query(
      `UPDATE public.pages SET first_served_at='2000-01-01 UTC',
         last_served_at='2100-01-01 UTC' WHERE project_id=$1`,
      [project],
    );
    expect(await recordServedPage(db, installation, origin, "/")).toBe(true);
    const saved = await db.query(
      `SELECT id FROM public.pages WHERE project_id=$1
       AND first_served_at='2000-01-01 UTC' AND last_served_at='2100-01-01 UTC'`,
      [project],
    );
    expect(saved.rows).toEqual([{ id: manual?.id }]);
  });
});

test("T4 • descoberta concorrente com cadastro manual mantém uma página", async () => {
  await withProjects(async (db, project, installation) => {
    const path = "/vendas";
    const [manual, ...visits] = await Promise.all([
      createPage(db, project, { path }),
      ...Array.from({ length: 8 }, (_, i) =>
        recordServedPage(
          db,
          installation,
          origin,
          path,
          new Date(1700000000007 - i),
        ),
      ),
    ]);
    expect(visits).toEqual(Array(8).fill(true));
    const saved = await db.query(
      `SELECT id, path, first_served_at = to_timestamp(1700000000) AND last_served_at = to_timestamp(1700000000.007) AS advanced
       FROM public.pages WHERE project_id=$1`,
      [project],
    );
    expect(saved.rows).toEqual([{ id: manual?.id, path, advanced: true }]);
  });
});
