import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import {
  PolicyConflictError,
  readProjectPolicies as read,
  saveProjectPolicies as save,
} from "../apps/admin/project-policies.js";

const defaults = {
  page: { enabled: false, paused: false, destination: null },
  conversion: { enabled: false, paused: false, destination: null },
};
const configured = {
  page: { enabled: true, paused: false, destination: "/" },
  conversion: { enabled: true, paused: true, destination: "/vendas" },
} as const;
const utc = expect.stringMatching(
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/,
);

async function fixture(run: (db: Pool, a: string, b: string) => Promise<void>) {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({
    connectionString: process.env.DATABASE_URL,
    options: "-c timezone=America/Sao_Paulo",
  });
  const a = randomUUID();
  const b = randomUUID();
  try {
    await db.query(
      `INSERT INTO projects(id,name,original_origin) VALUES
       ($1,'Políticas T5','http://127.0.0.1:5100'),
       ($2,'Políticas T5','http://127.0.0.1:5100')`,
      [a, b],
    );
    try {
      await run(db, a, b);
    } finally {
      await db.query("DELETE FROM projects WHERE id IN ($1,$2)", [a, b]);
    }
  } finally {
    await db.end();
  }
}

async function initial(db: Pool, id: string) {
  const state = await read(db, id);
  if (!state) throw Error("Projeto local ausente");
  expect(state).toStrictEqual({
    revision: expect.any(String),
    policies: defaults,
    history: [],
  });
  expect(state.revision).not.toBe("");
  return state;
}

test("T5 • políticas isolam homônimos, preservam revisão sem mudança e permitem leitura no arquivo", async () => {
  await fixture(async (db, a, b) => {
    const first = await initial(db, a);
    const other = await initial(db, b);
    const input = { revision: first.revision, policies: configured };
    const missing = randomUUID();
    expect(await read(db, missing)).toBeNull();
    expect(await save(db, missing, input)).toBeNull();
    expect(
      await save(db, a, { revision: first.revision, policies: defaults }),
    ).toStrictEqual(first);
    const saved = await save(db, a, input);
    if (!saved) throw Error("Políticas não salvas");
    expect(saved.revision).not.toBe(first.revision);
    expect(saved).toStrictEqual({
      revision: expect.any(String),
      policies: configured,
      history: [
        { revision: saved.revision, changedAt: utc, policies: configured },
      ],
    });
    expect(
      await save(db, a, { revision: saved.revision, policies: configured }),
    ).toStrictEqual(saved);
    await expect(save(db, a, input)).rejects.toThrow(PolicyConflictError);
    expect(await read(db, a)).toStrictEqual(saved);
    expect(await read(db, b)).toStrictEqual(other);

    await db.query("UPDATE projects SET archived=true WHERE id=$1", [a]);
    expect(await read(db, a)).toStrictEqual(saved);
    expect(
      await save(db, a, { revision: saved.revision, policies: defaults }),
    ).toBeNull();
    expect(await read(db, a)).toStrictEqual(saved);
    expect(await read(db, b)).toStrictEqual(other);
  });
});

test("T5 • gravações concorrentes com a mesma revisão geram um único histórico", async () => {
  await fixture(async (db, a, b) => {
    const { revision } = await initial(db, a);
    const other = await initial(db, b);
    const candidates = [
      { ...defaults, page: configured.page },
      { ...defaults, conversion: configured.conversion },
    ];
    const results = await Promise.allSettled(
      candidates.map((policies) => save(db, a, { revision, policies })),
    );
    const winner = results.findIndex((r) => r.status === "fulfilled");
    expect(winner).toBeGreaterThanOrEqual(0);
    expect(results[1 - winner]).toMatchObject({
      status: "rejected",
      reason: expect.any(PolicyConflictError),
    });
    const current = await read(db, a);
    if (!current) throw Error("Projeto local ausente");
    expect(current.revision).not.toBe(revision);
    const policies = candidates[winner];
    expect(current).toStrictEqual({
      revision: expect.any(String),
      policies,
      history: [{ revision: current.revision, changedAt: utc, policies }],
    });
    expect(results[winner]).toStrictEqual({
      status: "fulfilled",
      value: current,
    });
    expect(await read(db, b)).toStrictEqual(other);
  });
});

test("T5 • histórico retorna as 25 últimas mudanças reais em ordem decrescente e UTC", async () => {
  await fixture(async (db, a, b) => {
    let current = await initial(db, a);
    const other = await initial(db, b);
    const changes = [];
    for (let index = 0; index < 27; index++) {
      const policies = {
        page: { ...configured.page, paused: index % 2 === 1 },
        conversion: { ...configured.conversion, paused: index % 3 === 0 },
      };
      const saved = await save(db, a, { revision: current.revision, policies });
      if (!saved) throw Error("Políticas não salvas");
      expect(saved.revision).not.toBe(current.revision);
      changes.unshift({ revision: saved.revision, changedAt: utc, policies });
      current = saved;
    }
    expect(new Set(changes.map((change) => change.revision)).size).toBe(27);
    expect(current.history).toStrictEqual(changes.slice(0, 25));
    const stored = await db.query<{ changed_at: Date }>(
      "SELECT changed_at FROM public.policy_history WHERE project_id=$1 ORDER BY id DESC LIMIT 25",
      [a],
    );
    expect(current.history.map((change) => change.changedAt)).toEqual(
      stored.rows.map((row) => row.changed_at.toISOString()),
    );
    expect(await read(db, a)).toStrictEqual(current);
    expect(
      await save(db, a, {
        revision: current.revision,
        policies: current.policies,
      }),
    ).toStrictEqual(current);
    expect(await read(db, b)).toStrictEqual(other);
  });
});

test("T5 • rejeita campos extras, formatos inválidos e habilitação sem destino sem alterar o projeto", async () => {
  await fixture(async (db, a) => {
    const first = await initial(db, a);
    const { revision } = first;
    const valid = { revision, policies: configured };
    for (const input of [
      null,
      [],
      { revision },
      { policies: configured },
      { ...valid, revision: "inválida" },
      { ...valid, history: [] },
      { revision, policies: { page: configured.page } },
      { revision, policies: { ...configured, extra: true } },
    ])
      await expect(save(db, a, input)).rejects.toThrow(TypeError);
    for (const action of ["page", "conversion"] as const) {
      const rule = configured[action];
      for (const invalid of [
        { ...rule, destination: null },
        { ...rule, destination: "/outra" },
        { ...rule, enabled: 1 },
        { ...rule, paused: "false" },
        { ...rule, extra: true },
        { enabled: true, destination: "/" },
      ]) {
        const policies = { ...configured, [action]: invalid };
        await expect(save(db, a, { revision, policies })).rejects.toThrow(
          TypeError,
        );
      }
    }
    expect(await read(db, a)).toStrictEqual(first);
  });
});

test("T5 • perda de histórico não devolve políticas iniciais", async () => {
  await fixture(async (db, a) => {
    const { revision } = await initial(db, a);
    await save(db, a, { revision, policies: configured });
    await db.query("DELETE FROM policy_history WHERE project_id=$1", [a]);
    await expect(read(db, a)).rejects.toThrow(
      "Revisão de política inconsistente",
    );
  });
});
