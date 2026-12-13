import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import {
  editPage,
  PageConflictError,
  createPage,
  listPages,
  setPageArchived,
} from "../apps/admin/pages.js";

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
    expect(first).toEqual({
      id: expect.any(String),
      name: null,
      archived: false,
      revision: expect.any(String),
      path,
    });
    for (const copy of copies) expect(copy).toEqual(first);
    const other = await createPage(db, b, { path });
    expect(other).toEqual({
      id: expect.any(String),
      name: null,
      archived: false,
      revision: expect.any(String),
      path,
    });
    expect(other?.id).not.toBe(first?.id);
    await expect(listPages(db, b)).resolves.toEqual([other]);

    const root = await createPage(db, a, { path: "/" });
    const middle = await createPage(db, a, { path: "/B" });
    expect(root).toEqual({
      id: expect.any(String),
      name: null,
      archived: false,
      revision: expect.any(String),
      path: "/",
    });
    expect(middle).toEqual({
      id: expect.any(String),
      name: null,
      archived: false,
      revision: expect.any(String),
      path: "/B",
    });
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
      name: null,
      archived: false,
      revision: expect.any(String),
      path: limit,
    });
    for (const path of ["/A", "/a", "/a/"]) {
      await expect(createPage(db, id, { path })).resolves.toEqual({
        id: expect.any(String),
        name: null,
        archived: false,
        revision: expect.any(String),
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

test("T4 • nome de página, isolamento, revisão concorrente e arquivo", async () => {
  await withProjects(async (db, a, b) => {
    const page = (await createPage(db, a, { path: "/vendas" }))!;
    const { id, revision } = page;
    const edit = (input: unknown) => editPage(db, a, id, input);
    for (const bad of [
      null,
      {},
      { name: "x".repeat(81), revision },
      { name: "a\0", revision },
      { name: "a", revision, path: "/" },
      { name: 2, revision },
      { name: "x", revision: "x" },
    ]) {
      await expect(edit(bad)).rejects.toThrow(TypeError);
    }
    const input = { name: " Vendas ", revision };
    expect(await editPage(db, b, id, input)).toBeNull();
    await db.query(
      "UPDATE pages SET first_served_at=now(),last_served_at=now() WHERE id=$1",
      [id],
    );
    const [prior] = (await listPages(db, a))!;
    const results = await Promise.allSettled([edit(input), edit(input)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")?.reason).toBeInstanceOf(
      PageConflictError,
    );
    const [after] = (await listPages(db, a))!;
    expect(after).toEqual({
      ...prior,
      name: "Vendas",
      revision: expect.any(String),
    });
    expect(after.revision).not.toBe(revision);
    const cleared = await edit({ revision: after.revision, name: " " });
    expect(cleared?.name).toBeNull();
    const limit = "𐐀".repeat(79) + "é";
    const full = await edit({
      revision: cleared?.revision,
      name: limit.normalize("NFD"),
    });
    expect(full?.name).toBe(limit);
    await expect(
      db.query("UPDATE pages SET name='   ' WHERE id=$1", [id]),
    ).rejects.toMatchObject({ code: "23514" });
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      await client.query("UPDATE projects SET archived=true WHERE id=$1", [a]);
      const pending = edit({ revision: full?.revision, name: "Teste" });
      await client.query("COMMIT");
      expect(await pending).toBeNull();
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
    expect((await listPages(db, a))?.[0].name).toBe(limit);
  });
});

test("T4 • arquivo reversível isola projetos e exige revisão atual", async () => {
  await withProjects(async (db, a, b) => {
    const path = "/vendas";
    const page = (await createPage(db, a, { path }))!;
    const other = await createPage(db, b, { path });
    const { id } = page;
    const named = (await editPage(db, a, id, {
      revision: page.revision,
      name: "Vendas",
    }))!;
    const { revision } = named;
    const input = { revision, archived: true };
    const save = (value: unknown) => setPageArchived(db, a, id, value);
    for (const bad of [
      null,
      [],
      { revision },
      { archived: true },
      { revision, archived: "true" },
      { revision: "x", archived: false },
      { ...input, path },
      Object.create(input),
    ])
      await expect(save(bad)).rejects.toThrow(TypeError);
    for (const invalid of ["x", randomUUID()]) {
      expect(await setPageArchived(db, invalid, id, input)).toBeNull();
      expect(await setPageArchived(db, a, invalid, input)).toBeNull();
    }
    expect(await setPageArchived(db, b, id, input)).toBeNull();
    await expect(save({ ...input, revision: page.revision })).rejects.toThrow(
      PageConflictError,
    );
    const results = await Promise.allSettled([save(input), save(input)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")?.reason).toBeInstanceOf(
      PageConflictError,
    );
    const [saved] = (await listPages(db, a))!;
    expect(saved.revision).not.toBe(revision);
    await expect(
      editPage(db, a, id, { revision, name: "Concorrente" }),
    ).rejects.toThrow(PageConflictError);
    const archived = { id, archived: true, revision: saved.revision };
    expect(results).toContainEqual({ status: "fulfilled", value: archived });
    expect(saved).toEqual({ ...page, ...named, ...archived });
    expect(await createPage(db, a, { path })).toBeNull();
    expect(
      await editPage(db, a, id, { revision: saved.revision, name: "Outro" }),
    ).toBeNull();
    expect(await listPages(db, b)).toEqual([other]);
    const restored = await save({ revision: saved.revision, archived: false });
    expect(restored).toEqual({
      id,
      archived: false,
      revision: expect.any(String),
    });
    expect(restored?.revision).not.toBe(saved.revision);
    expect(await createPage(db, a, { path })).toEqual({
      ...page,
      ...named,
      ...restored,
    });
    await db.query("UPDATE projects SET archived=true WHERE id=$1", [a]);
    expect(await save({ ...input, revision: restored?.revision })).toBeNull();
    expect(await listPages(db, a)).toEqual([
      { ...page, ...named, ...restored },
    ]);
  });
});
