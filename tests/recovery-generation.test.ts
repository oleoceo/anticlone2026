import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";

test("T6 • geração de recuperação é transacional e exige uma exclusão efetiva", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const id = randomUUID();
  async function generation() {
    const { rows } = await db.query(
      "SELECT generation FROM public.recovery_generation FOR UPDATE",
    );
    expect(rows).toHaveLength(1);
    return rows[0].generation;
  }
  try {
    await db.query("BEGIN");
    await db.query(
      "INSERT INTO projects(id,original_origin) VALUES ($1,'http://127.0.0.1:53135')",
      [id],
    );
    const initial = await generation();
    await db.query("UPDATE projects SET archived=true WHERE id=$1", [id]);
    await db.query("DELETE FROM projects WHERE id=$1 AND NOT archived", [id]);
    expect(await generation()).toBe(initial);
    await db.query("SAVEPOINT removal");
    await db.query("DELETE FROM projects WHERE id=$1", [id]);
    expect(await generation()).not.toBe(initial);
    await db.query("ROLLBACK TO SAVEPOINT removal");
    expect(await generation()).toBe(initial);
    await db.query("DELETE FROM recovery_generation");
    await expect(
      db.query("DELETE FROM projects WHERE id=$1", [id]),
    ).rejects.toThrow("Geração de recuperação ausente");
  } finally {
    try {
      await db.query("ROLLBACK");
    } finally {
      await db.end();
    }
  }
});

test("T6 • exclusões distintas serializam a geração e permitem nova tentativa após rollback", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  const left = await db.connect();
  try {
    const right = await db.connect();
    try {
      const one = randomUUID(),
        two = randomUUID();
      for (const [client, id] of [
        [left, one],
        [right, two],
      ] as const) {
        await client.query("BEGIN");
        await client.query(
          "INSERT INTO projects(id,original_origin) VALUES ($1,'http://127.0.0.1:53135')",
          [id],
        );
      }
      await left.query("DELETE FROM projects WHERE id=$1", [one]);
      const deletion = "DELETE FROM projects WHERE id=$1";
      await right.query("SAVEPOINT competing");
      await right.query("SET LOCAL lock_timeout='200ms'");
      await expect(right.query(deletion, [two])).rejects.toMatchObject({
        code: "55P03",
      });
      await right.query("ROLLBACK TO competing");
      await left.query("ROLLBACK");
      const marker = "SELECT generation FROM recovery_generation FOR UPDATE";
      const before = await right.query(marker);
      expect((await right.query(deletion, [two])).rowCount).toBe(1);
      expect((await right.query(marker)).rows).not.toEqual(before.rows);
    } finally {
      try {
        await right.query("ROLLBACK");
      } finally {
        right.release();
      }
    }
  } finally {
    try {
      await left.query("ROLLBACK");
    } finally {
      left.release();
      await db.end();
    }
  }
});
