import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import {
  PercentageConflictError,
  readProjectPercentages as read,
  saveProjectPercentages as save,
} from "../apps/admin/project-percentages.js";
import type { Percentages } from "../packages/analytics/percentages.js";

const zero: Percentages = {
  page: { paid: 0, organic: 0, referral: 0, unknown: 0 },
  conversion: { paid: 0, organic: 0, referral: 0, unknown: 0 },
};
const rates: Percentages = {
  page: { paid: 10, organic: 20, referral: 30, unknown: 40 },
  conversion: { paid: 50, organic: 60, referral: 70, unknown: 100 },
};

async function fixture(
  run: (db: Pool, a: string, b: string, external: string) => Promise<void>,
) {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  try {
    await db.query(
      `INSERT INTO projects(id,name,original_origin) VALUES
       ($1,'Percentuais T5','http://127.0.0.1:5100'),
       ($2,'Percentuais T5','http://127.0.0.1:5100'),
       ($3,'Percentuais T5','https://externo.test')`,
      ids,
    );
    try {
      await run(db, ids[0], ids[1], ids[2]);
    } finally {
      await db.query("DELETE FROM projects WHERE id = ANY($1::uuid[])", [ids]);
    }
  } finally {
    await db.end();
  }
}

async function initial(db: Pool, project: string) {
  const current = await read(db, project);
  if (!current) throw Error("Configuração local ausente");
  expect(current).toStrictEqual({
    revision: expect.any(String),
    percentages: zero,
  });
  expect(current.revision.length).toBeGreaterThan(0);
  return current;
}

test("T5 • percentuais começam zerados, isolam homônimos e preservam revisão sem mudanças", async () => {
  await fixture(async (db, a, b, external) => {
    const first = await initial(db, a);
    const other = await initial(db, b);
    const input = { revision: first.revision, percentages: rates };
    for (const id of [randomUUID(), external]) {
      expect(await read(db, id)).toBeNull();
      expect(await save(db, id, input)).toBeNull();
    }
    expect(await save(db, a, first)).toStrictEqual(first);
    const saved = await save(db, a, input);
    if (!saved) throw Error("Configuração não salva");
    expect(saved.revision).not.toBe(first.revision);
    expect(saved.percentages).toStrictEqual(rates);
    expect(await read(db, a)).toStrictEqual(saved);
    expect(await save(db, a, saved)).toStrictEqual(saved);
    // A revisão vencida continua inválida mesmo com uma matriz idêntica.
    await expect(save(db, a, input)).rejects.toThrow(PercentageConflictError);
    expect(await read(db, a)).toStrictEqual(saved);
    expect(await read(db, b)).toStrictEqual(other);

    await db.query("UPDATE projects SET archived=true WHERE id=$1", [a]);
    expect(await read(db, a)).toStrictEqual(saved);
    expect(
      await save(db, a, { revision: saved.revision, percentages: zero }),
    ).toBeNull();
    expect(await read(db, a)).toStrictEqual(saved);
    expect(await read(db, b)).toStrictEqual(other);
  });
});

test("T5 • duas gravações com a mesma revisão persistem apenas a matriz vencedora", async () => {
  await fixture(async (db, a, b) => {
    const { revision } = await initial(db, a);
    const other = await initial(db, b);
    const candidates = [
      rates,
      { page: rates.conversion, conversion: rates.page },
    ];
    const results = await Promise.allSettled(
      candidates.map((percentages) => save(db, a, { revision, percentages })),
    );
    const winner = results.findIndex((result) => result.status === "fulfilled");
    expect(winner).toBeGreaterThanOrEqual(0);
    expect(results[1 - winner]).toMatchObject({
      status: "rejected",
      reason: expect.any(PercentageConflictError),
    });
    const current = await read(db, a);
    expect(current).toStrictEqual({
      revision: expect.any(String),
      percentages: candidates[winner],
    });
    expect(current?.revision).not.toBe(revision);
    expect(results[winner]).toStrictEqual({
      status: "fulfilled",
      value: current,
    });
    expect(await read(db, b)).toStrictEqual(other);
  });
});

test("T5 • entrada inválida não altera a matriz nem a revisão", async () => {
  await fixture(async (db, a) => {
    const before = await initial(db, a);
    const { revision } = before;
    const valid = { revision, percentages: rates };
    for (const input of [
      null,
      [],
      { revision },
      { percentages: rates },
      Object.create(valid),
      { ...valid, revision: "inválida" },
      { ...valid, revision: [revision] },
      { ...valid, extra: true },
      { revision, percentages: { page: rates.page } },
      {
        revision,
        percentages: {
          ...rates,
          conversion: { ...rates.conversion, unknown: 15 },
        },
      },
    ]) {
      await expect(save(db, a, input)).rejects.toThrow(TypeError);
    }
    expect(await read(db, a)).toStrictEqual(before);
  });
});
