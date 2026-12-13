import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import {
  EndpointConflictError,
  getEndpointSelection as get,
  listEndpointHistory as list,
  saveEndpointSelection as save,
  type EndpointSelection,
} from "../apps/admin/endpoint-selection.js";

function destinations({ mode, runtime, legacy }: EndpointSelection) {
  return { mode, runtime, legacy };
}

async function fixture(
  run: (
    db: Pool,
    project: string,
    id: string,
    initial: EndpointSelection,
  ) => Promise<void>,
) {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const project = randomUUID();
  const id = randomUUID();
  try {
    await db.query(
      "INSERT INTO projects(id,original_origin) VALUES ($1,'http://127.0.0.1:8081')",
      [project],
    );
    await db.query("INSERT INTO installations(id,project_id) VALUES ($1,$2)", [
      id,
      project,
    ]);
    const initial = await get(db, project, id);
    if (!initial) throw Error("Instalação indisponível");
    await run(db, project, id, initial);
  } finally {
    try {
      await db.query("DELETE FROM installations WHERE project_id=$1", [
        project,
      ]);
      await db.query("DELETE FROM projects WHERE id=$1", [project]);
    } finally {
      await db.end();
    }
  }
}

test("T4 • mudança apenas de modo, repetição, isolamento e leitura no arquivo", async () => {
  await fixture(async (db, project, id, initial) => {
    const sibling = randomUUID();
    await db.query("INSERT INTO installations(id,project_id) VALUES ($1,$2)", [
      sibling,
      project,
    ]);
    expect(await list(db, project, id)).toEqual([]);
    expect(await save(db, project, id, initial)).toEqual(initial);
    expect(await list(db, project, id)).toEqual([]);
    const saved = (await save(db, project, id, {
      ...initial,
      mode: "individual",
    }))!;
    expect(saved.revision).not.toBe(initial.revision);
    expect(await save(db, project, id, saved)).toEqual(saved);
    await expect(
      save(db, project, id, { ...saved, revision: initial.revision }),
    ).rejects.toThrow(EndpointConflictError);
    const history = await list(db, project, id);
    expect(history).toEqual([
      {
        revision: saved.revision,
        changedAt: expect.stringMatching(
          /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/,
        ),
        previous: { mode: "shared", runtime: "default", legacy: "default" },
        current: { mode: "individual", runtime: "default", legacy: "default" },
      },
    ]);
    expect(await list(db, project, sibling)).toEqual([]);
    await fixture(async (pool, other, foreign) => {
      expect(await list(pool, other, id)).toBeNull();
      expect(await list(pool, project, foreign)).toBeNull();
    });
    expect(await list(db, project, randomUUID())).toBeNull();
    expect(await list(db, "inválido", id)).toBeNull();
    expect(await list(db, project, "inválida")).toBeNull();
    await db.query("UPDATE projects SET archived=true WHERE id=$1", [project]);
    expect(
      await save(db, project, id, { ...saved, runtime: "alternate" }),
    ).toBeNull();
    expect(await list(db, project, id)).toEqual(history);
    await db.query(
      "UPDATE projects SET original_origin='https://example.invalid' WHERE id=$1",
      [project],
    );
    expect(await list(db, project, id)).toBeNull();
  });
});

test("T4 • somente a escrita vencedora registra a mudança de destinos", async () => {
  await fixture(async (db, project, id, initial) => {
    const results = await Promise.allSettled([
      save(db, project, id, {
        ...initial,
        mode: "individual",
        runtime: "alternate",
      }),
      save(db, project, id, {
        ...initial,
        mode: "individual",
        legacy: "alternate",
      }),
    ]);
    const saved = (await get(db, project, id))!;
    expect(results).toContainEqual({ status: "fulfilled", value: saved });
    expect(results).toContainEqual({
      status: "rejected",
      reason: expect.any(EndpointConflictError),
    });
    expect(saved.runtime).not.toBe(saved.legacy);
    expect(await list(db, project, id)).toEqual([
      {
        revision: saved.revision,
        changedAt: expect.any(String),
        previous: destinations(initial),
        current: destinations(saved),
      },
    ]);
  });
});

test("T4 • falha ao gravar o histórico reverte a seleção e a revisão", async () => {
  await fixture(async (db, project, id, initial) => {
    const saved = (await save(db, project, id, {
      ...initial,
      mode: "individual",
    }))!;
    const before = await list(db, project, id);
    // Bloqueia apenas a escrita do histórico, sem modificar o esquema compartilhado.
    const writer = new Pool({
      connectionString: process.env.DATABASE_URL,
      lock_timeout: 250,
    });
    const lock = await db.connect();
    try {
      await lock.query("BEGIN");
      await lock.query("LOCK TABLE public.endpoint_history IN SHARE MODE");
      await expect(
        save(writer, project, id, { ...saved, legacy: "alternate" }),
      ).rejects.toMatchObject({ code: "55P03" });
    } finally {
      await lock.query("ROLLBACK");
      lock.release();
      await writer.end();
    }
    expect(await get(db, project, id)).toEqual(saved);
    expect(await list(db, project, id)).toEqual(before);
  });
});

test("T4 • mantém 27 revisões e retorna as 25 mais recentes por data e desempate", async () => {
  await fixture(async (db, project, id, initial) => {
    let current = initial;
    const revisions: string[] = [];
    for (let n = 0; n < 27; n++) {
      const target = n % 2 ? "default" : "alternate";
      current = (await save(db, project, id, {
        ...current,
        runtime: target,
        legacy: target,
      }))!;
      revisions.push(current.revision);
    }
    const updated = await db.query(
      `UPDATE endpoint_history SET changed_at = CASE WHEN revision=$2
       THEN timestamptz '2026-01-01 21:00:00.123-03'
       ELSE timestamptz '2026-01-01 00:00:00+00' END WHERE installation_id=$1`,
      [id, revisions[0]],
    );
    expect(updated.rowCount).toBe(27);
    const changes = (await list(db, project, id))!;
    expect(changes.map((entry) => entry.revision)).toEqual([
      revisions[0],
      ...revisions.slice(-24).reverse(),
    ]);
    expect(changes[0].changedAt).toBe("2026-01-02T00:00:00.123Z");
    expect(changes[0].previous).toEqual(destinations(initial));
    expect(changes[0].current).toEqual({
      mode: "shared",
      runtime: "alternate",
      legacy: "alternate",
    });
  });
});
