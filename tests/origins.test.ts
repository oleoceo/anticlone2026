import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { addOrigin, listOrigins, removeOrigin } from "../apps/admin/origins.js";

const base = "http://127.0.0.1:";
const original = base + "3000";
const origin = base + "4000";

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
    expect(await listOrigins(db, a)).toEqual([]);
    await expect(addOrigin(db, a, { origin: original })).rejects.toThrow(
      TypeError,
    );
    const copies = await Promise.all(
      Array.from({ length: 8 }, () => addOrigin(db, a, { origin })),
    );
    const first = copies[0]!;
    expect(first).toEqual({ id: expect.any(String), origin });
    for (const copy of copies) expect(copy).toEqual(first);
    const other = (await addOrigin(db, b, { origin }))!;
    expect(other.id).not.toBe(first.id);
    expect(await removeOrigin(db, b, first.id)).toBe(false);
    expect(await removeOrigin(db, a, "inválido")).toBe(false);
    for (const id of [randomUUID(), "inválido"]) {
      expect(await listOrigins(db, id)).toBeNull();
      expect(await addOrigin(db, id, { origin })).toBeNull();
      expect(await removeOrigin(db, id, first.id)).toBe(false);
    }
    const high = await addOrigin(db, a, { origin: base + "65535" });
    const low = await addOrigin(db, a, { origin: base + "1" });
    expect(high?.origin).toBe(base + "65535");
    expect(low?.origin).toBe(base + "1");
    expect(await listOrigins(db, a)).toEqual([low, first, high]);
    const results = await Promise.all([
      removeOrigin(db, a, first.id),
      removeOrigin(db, a, first.id),
    ]);
    expect(results.sort()).toEqual([false, true]);
    expect(await listOrigins(db, a)).toEqual([low, high]);
    expect(await listOrigins(db, b)).toEqual([other]);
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
      { origin: 42 },
      { origin, extra: true },
      { origin, [Symbol()]: true },
      Object.create({ origin }),
    ])
      await expect(addOrigin(db, a, input)).rejects.toThrow(TypeError);

    const insert = (id: string, value: string | null) =>
      db.query(
        "INSERT INTO public.authorized_origins(project_id, origin) VALUES ($1,$2)",
        [id, value],
      );
    const saved = (await addOrigin(db, b, { origin }))!;
    await expect(insert(b, origin)).rejects.toMatchObject({ code: "23505" });
    await expect(insert(randomUUID(), origin)).rejects.toMatchObject({
      code: "23503",
    });
    await expect(insert(a, null)).rejects.toMatchObject({ code: "23502" });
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
      await expect(addOrigin(db, a, { origin: invalid })).rejects.toThrow(
        TypeError,
      );
      await expect(insert(a, invalid)).rejects.toMatchObject({ code: "23514" });
      await db.query(
        "UPDATE public.projects SET original_origin=$2 WHERE id=$1",
        [b, invalid],
      );
      expect(await addOrigin(db, b, { origin: original })).toBeNull();
      expect(await removeOrigin(db, b, saved.id)).toBe(false);
    }
    expect(await listOrigins(db, b)).toEqual([saved]);
  });
});

test("T4 • arquivo concorrente bloqueia inclusão e remoção", async () => {
  await withProjects(async (db, a) => {
    const saved = (await addOrigin(db, a, { origin }))!;
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "UPDATE public.projects SET archived=true WHERE id=$1",
        [a],
      );
      const writes = Promise.allSettled([
        addOrigin(db, a, { origin: base + "81" }),
        removeOrigin(db, a, saved.id),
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
    expect(await listOrigins(db, a)).toEqual([saved]);
  });
});
