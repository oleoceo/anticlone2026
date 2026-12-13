import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import {
  DistributionConflictError,
  getDistribution as get,
  setDistribution as set,
} from "../apps/admin/distribution.js";

async function withInstallation(
  run: (db: Pool, project: string, id: string, other: string) => Promise<void>,
) {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL obrigatória");
  const project = randomUUID();
  const other = randomUUID();
  const id = randomUUID();
  const db = new Pool({
    connectionString: process.env.DATABASE_URL,
    application_name: project,
  });
  try {
    await db.query(
      `INSERT INTO public.projects(id, original_origin)
       VALUES ($1,'http://127.0.0.1:65535'), ($2,'http://127.0.0.1:1')`,
      [project, other],
    );
    await db.query(
      "INSERT INTO public.installations(id, project_id) VALUES ($1,$2)",
      [id, project],
    );
    await run(db, project, id, other);
  } finally {
    try {
      await db.query("DELETE FROM public.installations WHERE project_id=$1", [
        project,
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

test("T4 • distribuição por instalação e isolamento entre projetos", async () => {
  await withInstallation(async (db, project, id, other) => {
    const sibling = randomUUID();
    await db.query(
      "INSERT INTO public.installations(id, project_id) VALUES ($1,$2)",
      [sibling, project],
    );
    const initial = (await get(db, project, id))!;
    expect(initial).toEqual({
      bootstrap: "alias",
      legacy: "alias",
      revision: expect.any(String),
    });
    const untouched = (await get(db, project, sibling))!;
    expect(untouched.revision).not.toBe(initial.revision);
    const input = { ...initial, bootstrap: "1.0.0", legacy: "1.1.0" };
    for (const [p, i] of [
      [other, id],
      ["inválido", id],
      [project, "inválido"],
      [project, randomUUID()],
    ]) {
      expect(await get(db, p, i)).toBeNull();
      expect(await set(db, p, i, input)).toBeNull();
    }
    const saved = (await set(db, project, id, input))!;
    expect(saved).toEqual({ ...input, revision: expect.any(String) });
    expect(saved.revision).not.toBe(initial.revision);
    expect(await get(db, project, id)).toEqual(saved);
    expect(await get(db, project, sibling)).toEqual(untouched);
    await expect(set(db, project, id, initial)).rejects.toThrow(
      DistributionConflictError,
    );
    for (const origin of [
      "https://example.invalid",
      "http://127.0.0.1:80",
      "http://127.0.0.1:65536",
    ]) {
      await db.query(
        "UPDATE public.projects SET original_origin=$2 WHERE id=$1",
        [project, origin],
      );
      expect(await get(db, project, id)).toBeNull();
      expect(await set(db, project, id, saved)).toBeNull();
    }
  });
});

test("T4 • apenas uma escrita concorrente consome a revisão", async () => {
  await withInstallation(async (db, project, id) => {
    const initial = (await get(db, project, id))!;
    const results = await Promise.allSettled([
      set(db, project, id, { ...initial, bootstrap: "1.1.0" }),
      set(db, project, id, { ...initial, legacy: "1.0.0" }),
    ]);
    const saved = (await get(db, project, id))!;
    expect(saved.revision).not.toBe(initial.revision);
    expect(results).toEqual(
      expect.arrayContaining([
        { status: "fulfilled", value: saved },
        { status: "rejected", reason: expect.any(DistributionConflictError) },
      ]),
    );
    expect([
      ["1.1.0", "alias"],
      ["alias", "1.0.0"],
    ]).toContainEqual([saved.bootstrap, saved.legacy]);
  });
});

test("T4 • arquivamento concorrente preserva apenas a leitura", async () => {
  await withInstallation(async (db, project, id) => {
    const initial = (await get(db, project, id))!;
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "UPDATE public.projects SET archived=true WHERE id=$1",
        [project],
      );
      const write = Promise.allSettled([
        set(db, project, id, { ...initial, legacy: "1.1.0" }),
      ]);
      let waiting = false;
      const deadline = Date.now() + 2000;
      while (!waiting && Date.now() < deadline) {
        const result = await db.query(
          `SELECT 1 FROM pg_stat_activity
           WHERE application_name=$1 AND wait_event_type='Lock'`,
          [project],
        );
        waiting = !!result.rowCount;
      }
      await client.query("COMMIT");
      expect(await write).toEqual([{ status: "fulfilled", value: null }]);
      expect(waiting).toBe(true);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    expect(await set(db, project, id, initial)).toBeNull();
    expect(await get(db, project, id)).toEqual(initial);
  });
});

test("T4 • formato exato, entradas arbitrárias e limites SQL", async () => {
  await withInstallation(async (db, project, id) => {
    const initial = (await get(db, project, id))!;
    for (const input of [
      undefined,
      null,
      false,
      1,
      "alias",
      Symbol(),
      [],
      {},
      Object.assign([], initial),
      Object.create(initial),
      { ...initial, extra: true },
      { ...initial, [Symbol()]: true },
      Object.defineProperty({ ...initial }, "extra", { value: false }),
      Object.defineProperty({ ...initial }, "legacy", {
        get() {
          throw Error("Getter executado");
        },
      }),
      { ...initial, revision: "inválida" },
      { ...initial, revision: null },
      { ...initial, revision: [initial.revision] },
      { bootstrap: "alias", legacy: "alias" },
    ]) {
      await expect(set(db, project, id, input)).rejects.toThrow(TypeError);
    }
    for (const key of ["bootstrap", "legacy"]) {
      for (const value of [
        null,
        false,
        1,
        {},
        ["alias"],
        "",
        "Alias",
        "alias ",
        "1.2.0",
      ]) {
        await expect(
          set(db, project, id, { ...initial, [key]: value }),
        ).rejects.toThrow(TypeError);
        if (value === null || typeof value === "string") {
          await expect(
            db.query(
              `UPDATE public.installations SET ${key}_route=$2 WHERE id=$1`,
              [id, value],
            ),
          ).rejects.toMatchObject({ code: value === null ? "23502" : "23514" });
        }
      }
    }
    await expect(
      db.query(
        "UPDATE public.installations SET distribution_revision=NULL WHERE id=$1",
        [id],
      ),
    ).rejects.toMatchObject({ code: "23502" });
    expect(await get(db, project, id)).toEqual(initial);
  });
});
