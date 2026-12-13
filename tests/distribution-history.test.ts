import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import {
  DistributionConflictError,
  getDistribution as get,
  listDistributionHistory as list,
  setDistribution as set,
} from "../apps/admin/distribution.js";

async function fixture(
  run: (
    db: Pool,
    project: string,
    id: string,
    other: string,
    sibling: string,
  ) => Promise<void>,
) {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL obrigatória");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const project = randomUUID(),
    other = randomUUID(),
    id = randomUUID(),
    sibling = randomUUID();
  try {
    await db.query(
      `INSERT INTO public.projects(id, original_origin)
      VALUES ($1,'http://127.0.0.1:8081'), ($2,'http://127.0.0.1:8082')`,
      [project, other],
    );
    await db.query(
      "INSERT INTO public.installations(id, project_id) VALUES ($1,$2),($3,$2)",
      [id, project, sibling],
    );
    await run(db, project, id, other, sibling);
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

test("T4 • histórico vazio, mudanças reais, isolamento e consulta após arquivamento", async () => {
  await fixture(async (db, p, id, other, sibling) => {
    const initial = (await get(db, p, id))!;
    expect(await list(db, p, id)).toEqual([]);
    expect(await set(db, p, id, initial)).toEqual(initial);
    expect(await list(db, p, id)).toEqual([]);
    const saved = (await set(db, p, id, { ...initial, legacy: "1.0.0" }))!;
    expect(await set(db, p, id, saved)).toEqual(saved);
    await expect(
      set(db, p, id, { ...saved, revision: initial.revision }),
    ).rejects.toThrow(DistributionConflictError);
    const history = (await list(db, p, id))!;
    expect(history).toEqual([
      {
        revision: saved.revision,
        changedAt: expect.any(String),
        previous: { bootstrap: "alias", legacy: "alias" },
        current: { bootstrap: "alias", legacy: "1.0.0" },
      },
    ]);
    expect(new Date(history[0].changedAt).toISOString()).toBe(
      history[0].changedAt,
    );
    expect(await list(db, p, sibling)).toEqual([]);
    for (const [project, installation] of [
      [other, id],
      [p, randomUUID()],
      ["x", id],
      [p, "x"],
    ])
      expect(await list(db, project, installation)).toBeNull();
    await db.query("UPDATE public.projects SET archived=true WHERE id=$1", [p]);
    expect(await set(db, p, id, { ...saved, bootstrap: "1.1.0" })).toBeNull();
    expect(await list(db, p, id)).toEqual(history);
    await db.query(
      "UPDATE public.projects SET original_origin='https://example.invalid' WHERE id=$1",
      [p],
    );
    expect(await list(db, p, id)).toBeNull();
    await db.query("DELETE FROM public.installations WHERE id=$1", [id]);
    expect(
      (
        await db.query(
          "SELECT 1 FROM public.distribution_history WHERE installation_id=$1",
          [id],
        )
      ).rowCount,
    ).toBe(0);
  });
});

test("T4 • escritas concorrentes produzem uma única mudança", async () => {
  await fixture(async (db, p, id) => {
    const initial = (await get(db, p, id))!;
    const results = await Promise.allSettled([
      set(db, p, id, { ...initial, bootstrap: "1.0.0" }),
      set(db, p, id, { ...initial, legacy: "1.1.0" }),
    ]);
    const saved = (await get(db, p, id))!;
    expect(results).toContainEqual({ status: "fulfilled", value: saved });
    expect(results).toContainEqual({
      status: "rejected",
      reason: expect.any(DistributionConflictError),
    });
    expect(await list(db, p, id)).toEqual([
      expect.objectContaining({
        revision: saved.revision,
        current: { bootstrap: saved.bootstrap, legacy: saved.legacy },
      }),
    ]);
  });
});

test("T4 • falha na inserção reverte distribuição e preserva histórico", async () => {
  await fixture(async (db, p, id) => {
    const initial = (await get(db, p, id))!;
    const saved = (await set(db, p, id, { ...initial, bootstrap: "1.1.0" }))!;
    const before = await list(db, p, id);
    const constraint = `"fail_${id}"`;
    await db.query(`ALTER TABLE public.distribution_history ADD CONSTRAINT ${constraint}
      CHECK (installation_id <> '${id}') NOT VALID`);
    try {
      await expect(
        set(db, p, id, { ...saved, legacy: "1.0.0" }),
      ).rejects.toMatchObject({ code: "23514" });
      expect(await get(db, p, id)).toEqual(saved);
      expect(await list(db, p, id)).toEqual(before);
    } finally {
      await db.query(
        `ALTER TABLE public.distribution_history DROP CONSTRAINT ${constraint}`,
      );
    }
  });
});

test("T4 • preserva todas as revisões e limita a leitura a 25 com desempate", async () => {
  await fixture(async (db, p, id) => {
    let saved = (await get(db, p, id))!;
    const revisions: string[] = [];
    for (let i = 0; i < 27; i++) {
      saved = (await set(db, p, id, {
        ...saved,
        bootstrap: i % 2 ? "alias" : "1.0.0",
      }))!;
      revisions.push(saved.revision);
    }
    const updated = await db.query(
      `UPDATE public.distribution_history
      SET changed_at = CASE WHEN revision=$2 THEN '2026-01-02T00:00:00Z'::timestamptz
        ELSE '2026-01-01T00:00:00Z'::timestamptz END WHERE installation_id=$1`,
      [id, revisions[0]],
    );
    expect(updated.rowCount).toBe(27);
    const history = (await list(db, p, id))!;
    expect(history.map((change) => change.revision)).toEqual([
      revisions[0],
      ...revisions.slice(-24).reverse(),
    ]);
    expect(history[0].changedAt).toBe("2026-01-02T00:00:00.000Z");
    expect(history[1].previous.bootstrap).toBe("alias");
    expect(history[2].previous.bootstrap).toBe("1.0.0");
  });
});
