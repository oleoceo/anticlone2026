import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import {
  addAuthorizedPath as add,
  listAuthorizedPaths as list,
  removeAuthorizedPath as remove,
} from "../apps/admin/authorized-paths.js";
import { addOrigin, listOrigins, removeOrigin } from "../apps/admin/origins.js";

const base = "http://127.0.0.1:";
const original = base + "3000";
const origin = base + "4000";
const path = "/vendas";

async function withProjects(
  run: (db: Pool, a: string, b: string) => Promise<void>,
) {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL obrigatória");
  const ids = [randomUUID(), randomUUID()] as const;
  const db = new Pool({
    connectionString: process.env.DATABASE_URL,
    application_name: ids[0],
  });
  try {
    await db.query(
      "INSERT INTO public.projects(id, original_origin) VALUES ($1,$3), ($2,$4)",
      [...ids, original, base + "1"],
    );
    await run(db, ...ids);
  } finally {
    try {
      await db.query(
        "DELETE FROM public.authorized_paths WHERE project_id IN ($1,$2)",
        [...ids],
      );
      await db.query(
        "DELETE FROM public.authorized_origins WHERE project_id IN ($1,$2)",
        [...ids],
      );
      await db.query("DELETE FROM public.projects WHERE id IN ($1,$2)", [
        ...ids,
      ]);
    } finally {
      await db.end();
    }
  }
}

test("T4 • concorrência, isolamento, ordem e preservação da original", async () => {
  await withProjects(async (db, a, b) => {
    expect(await list(db, a)).toEqual([]);
    await expect(add(db, a, { origin: original, path })).rejects.toThrow(
      TypeError,
    );
    const copies = await Promise.all(
      Array.from({ length: 8 }, () => add(db, a, { origin, path })),
    );
    const first = copies[0]!;
    expect(first).toEqual({ id: expect.any(String), origin, path });
    for (const copy of copies) expect(copy).toEqual(first);
    const other = (await add(db, b, { origin, path }))!;
    expect(other.id).not.toBe(first.id);
    expect(await remove(db, b, first.id)).toBe(false);
    expect(await remove(db, a, "inválido")).toBe(false);
    for (const id of [randomUUID(), "inválido"]) {
      expect(await list(db, id)).toBeNull();
      expect(await add(db, id, { origin, path })).toBeNull();
      expect(await remove(db, id, first.id)).toBe(false);
    }
    const high = await add(db, a, { path, origin: base + "65535" });
    const low = await add(db, a, { path, origin: base + "1" });
    expect(high?.origin).toBe(base + "65535");
    expect(low?.origin).toBe(base + "1");
    expect(await list(db, a)).toEqual([low, first, high]);
    const results = await Promise.all([
      remove(db, a, first.id),
      remove(db, a, first.id),
    ]);
    expect(results.sort()).toEqual([false, true]);
    expect(await list(db, a)).toEqual([low, high]);
    expect(await list(db, b)).toEqual([other]);
    const project = await db.query(
      "SELECT original_origin FROM public.projects WHERE id=$1",
      [a],
    );
    expect(project.rows).toEqual([{ original_origin: original }]);
  });
});

test("T4 • formato exato, limites SQL e elegibilidade do projeto", async () => {
  await withProjects(async (db, a, b) => {
    for (const input of [
      null,
      origin,
      [],
      {},
      { origin },
      { path },
      { origin: 42, path },
      { origin, path: 42 },
      { origin, path: [path] },
      { origin, path, extra: true },
      { origin, path, [Symbol()]: true },
      Object.create({ origin, path }),
    ])
      await expect(add(db, a, input)).rejects.toThrow(TypeError);

    const insert = (
      id: string,
      value: string | null,
      route: string | null = path,
    ) =>
      db.query(
        `INSERT INTO public.authorized_paths(project_id, origin, path)
         VALUES ($1,$2,$3)`,
        [id, value, route],
      );
    const saved = (await add(db, b, { origin, path }))!;
    await expect(insert(b, origin)).rejects.toMatchObject({ code: "23505" });
    await expect(insert(randomUUID(), origin)).rejects.toMatchObject({
      code: "23503",
    });
    await expect(insert(a, null)).rejects.toMatchObject({ code: "23502" });
    await expect(insert(a, origin, null)).rejects.toMatchObject({
      code: "23502",
    });
    for (const route of [
      "",
      "//",
      "/outra",
      "/Vendas",
      "/vendas/",
      "/vendas/x",
      "/%76endas",
      "/?",
      "/#x",
      "/vendas?q=1",
      "/vendas#",
      "/vendas\n",
    ]) {
      await expect(add(db, a, { origin, path: route })).rejects.toThrow(
        TypeError,
      );
      await expect(insert(a, origin, route)).rejects.toMatchObject({
        code: "23514",
      });
    }
    for (const invalid of [
      "https://example.invalid:1234",
      "https://127.0.0.1:443",
      "http://localhost:1234",
      "http://127.1:1234",
      "http://127.0.0.1",
      "http://user@127.0.0.1:1234",
      " " + origin,
      ...[
        "",
        "0",
        "01",
        "80",
        "65536",
        "999999999999",
        "2/",
        "2?q",
        "2#x",
        "2\n",
      ].map((port) => base + port),
    ]) {
      await expect(add(db, a, { path, origin: invalid })).rejects.toThrow(
        TypeError,
      );
      await expect(insert(a, invalid)).rejects.toMatchObject({ code: "23514" });
      await db.query(
        "UPDATE public.projects SET original_origin=$2 WHERE id=$1",
        [b, invalid],
      );
      expect(await add(db, b, { origin: original, path })).toBeNull();
      expect(await remove(db, b, saved.id)).toBe(false);
    }
    expect(await list(db, b)).toEqual([saved]);
  });
});

test("T4 • arquivo concorrente bloqueia inclusão e remoção", async () => {
  await withProjects(async (db, a) => {
    const saved = (await add(db, a, { origin, path }))!;
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "UPDATE public.projects SET archived=true WHERE id=$1",
        [a],
      );
      const writes = Promise.allSettled([
        add(db, a, { path, origin: base + "81" }),
        remove(db, a, saved.id),
      ]);
      let waiting = 0;
      const deadline = Date.now() + 2000;
      while (waiting < 2 && Date.now() < deadline) {
        const { rows } = await db.query<{ count: number }>(
          `SELECT count(*)::int AS count FROM pg_stat_activity
           WHERE application_name = $1 AND wait_event_type = 'Lock'`,
          [a],
        );
        waiting = rows[0].count;
      }
      await client.query("COMMIT");
      expect(await writes).toEqual([
        { status: "fulfilled", value: null },
        { status: "fulfilled", value: false },
      ]);
      expect(waiting).toBe(2);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    expect(await list(db, a)).toEqual([saved]);
  });
});

test("T4 • rotas independentes da origem inteira e do cadastro de páginas", async () => {
  await withProjects(async (db, a) => {
    const sales = (await add(db, a, { origin, path }))!;
    expect(await listOrigins(db, a)).toEqual([]);
    expect(await list(db, a)).toEqual([sales]);
    const root = (await add(db, a, { origin, path: "/" }))!;
    expect(await list(db, a)).toEqual([root, sales]);
    const whole = (await addOrigin(db, a, { origin }))!;
    expect(await remove(db, a, whole.id)).toBe(false);
    expect(await remove(db, a, root.id)).toBe(true);
    expect(await listOrigins(db, a)).toEqual([whole]);
    expect(await removeOrigin(db, a, whole.id)).toBe(true);
    expect(await list(db, a)).toEqual([sales]);
    const pages = await db.query(
      "SELECT id FROM public.pages WHERE project_id = $1",
      [a],
    );
    expect(pages.rows).toEqual([]);
  });
});
