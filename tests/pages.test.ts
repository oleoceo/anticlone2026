import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { createPage, listPages } from "../apps/admin/pages.js";

async function withProjects(
  run: (db: Pool, a: string, b: string) => Promise<void>,
) {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL obrigatória");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const ids = [randomUUID(), randomUUID()] as const;
  try {
    await db.query(
      `INSERT INTO public.projects (id, original_origin)
       VALUES ($1,'http://127.0.0.1:1'), ($2,'http://127.0.0.1:65535')`,
      [...ids],
    );
    await run(db, ...ids);
  } finally {
    try {
      await db.query("DELETE FROM public.pages WHERE project_id IN ($1,$2)", [
        ...ids,
      ]);
      await db.query("DELETE FROM public.projects WHERE id IN ($1,$2)", [
        ...ids,
      ]);
    } finally {
      await db.end();
    }
  }
}

test("T4 • páginas concorrentes, isolamento, ordem e arquivo", async () => {
  await withProjects(async (db, a, b) => {
    for (const id of ["inválido", randomUUID()]) {
      await expect(listPages(db, id)).resolves.toBeNull();
      await expect(createPage(db, id, { path: "/" })).resolves.toBeNull();
    }
    await expect(listPages(db, a)).resolves.toEqual([]);
    for (const bad of [
      "//",
      "/a//b",
      "/../x",
      "/a?b",
      "/a#b",
      "/x%20",
      "/a b",
      "/e\u0301",
    ])
      await expect(
        db.query("INSERT INTO pages(project_id,path) VALUES($1,$2)", [a, bad]),
      ).rejects.toMatchObject({ code: "23514" });
    const path = "/Z-é.2_字/٣/";
    const copies = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        createPage(db, a, {
          path: i % 2 ? path : " " + path.normalize("NFD") + " ",
        }),
      ),
    );
    const first = copies[0];
    expect(first).toEqual({ id: expect.any(String), path });
    for (const copy of copies) expect(copy).toEqual(first);
    const other = await createPage(db, b, { path });
    expect(other).toEqual({ id: expect.any(String), path });
    expect(other?.id).not.toBe(first?.id);
    await expect(listPages(db, b)).resolves.toEqual([other]);

    const root = await createPage(db, a, { path: "/" });
    const middle = await createPage(db, a, { path: "/B" });
    expect(root).toEqual({ id: expect.any(String), path: "/" });
    expect(middle).toEqual({ id: expect.any(String), path: "/B" });
    await db.query("UPDATE public.projects SET archived=true WHERE id=$1", [a]);
    for (const candidate of [path, "/nova"]) {
      await expect(createPage(db, a, { path: candidate })).resolves.toBeNull();
    }
    await expect(listPages(db, a)).resolves.toEqual([root, middle, first]);
  });
});

test("T4 • formato exato, limites Unicode e origem local canônica", async () => {
  await withProjects(async (db, id) => {
    const limit = "/" + "𐐀".repeat(254) + "é";
    for (const input of [
      null,
      [],
      {},
      "/",
      { path: 1 },
      { path: "/", extra: true },
      Object.create({ path: "/" }),
      ...[
        "",
        "a",
        "//",
        "/a//",
        "/a//b",
        "/.",
        "/a/../b",
        "/a/./",
        "/..",
        "/x?q",
        "/x#f",
        "http://127.0.0.1:1/",
        "//host",
        "/%61",
        "/a\\b",
        "/a b",
        "/a\0",
        "/😀",
        limit + "/",
      ].map((path) => ({ path })),
    ]) {
      await expect(createPage(db, id, input)).rejects.toThrow(TypeError);
    }
    await expect(
      createPage(db, id, { path: limit.normalize("NFD") }),
    ).resolves.toEqual({
      id: expect.any(String),
      path: limit,
    });
    for (const path of ["/A", "/a", "/a/"]) {
      await expect(createPage(db, id, { path })).resolves.toEqual({
        id: expect.any(String),
        path,
      });
    }
    for (const origin of [
      "https://example.invalid:1234",
      "http://localhost:1234",
      "http://127.0.0.1",
      "http://127.0.0.1:1/",
      "http://127.0.0.1:01",
      "http://127.0.0.1:0",
      "http://127.0.0.1:80",
      "http://127.0.0.1:65536",
    ]) {
      await db.query(
        "UPDATE public.projects SET original_origin=$2 WHERE id=$1",
        [id, origin],
      );
      for (const path of ["/a", "/nova"]) {
        await expect(createPage(db, id, { path })).resolves.toBeNull();
      }
    }
    await expect(listPages(db, id)).resolves.toHaveLength(4);
  });
});
