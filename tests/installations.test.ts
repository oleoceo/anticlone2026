import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import {
  createInstallation,
  InstallationConflictError,
} from "../apps/admin/installations.js";

test("T4 • provisionamento concorrente, isolamento e inserts antigos", async () => {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL obrigatória");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const a = randomUUID();
  const b = randomUUID();
  const requestId = randomUUID();
  try {
    await db.query(
      "INSERT INTO projects VALUES ($1,'http://127.0.0.1:1'), ($2,'http://127.0.0.1:65535')",
      [a, b],
    );
    await db.query("INSERT INTO installations VALUES ($1,$3), ($2,$3)", [
      randomUUID(),
      randomUUID(),
      a,
    ]);
    const copies = await Promise.all(
      Array.from({ length: 8 }, () =>
        createInstallation(db, a, { requestId, name: "  Início  " }),
      ),
    );
    const first = copies[0];
    expect(first).toEqual({
      id: expect.any(String),
      projectId: a,
      name: "Início",
    });
    expect(first?.id).not.toBe(requestId);
    for (const copy of copies) expect(copy).toEqual(first);
    await expect(
      createInstallation(db, a, { requestId, name: "Início" }),
    ).resolves.toEqual(first);
    for (const input of [{ requestId }, { requestId, name: "Outro" }]) {
      await expect(createInstallation(db, a, input)).rejects.toThrow(
        InstallationConflictError,
      );
    }

    const other = await createInstallation(db, b, { requestId });
    expect(other).toEqual({ id: expect.any(String), projectId: b, name: null });
    expect(other?.id).not.toBe(first?.id);
    await expect(createInstallation(db, b, { requestId })).resolves.toEqual(
      other,
    );
    const race = randomUUID();
    const results = await Promise.allSettled(
      ["A", "B"].map((name) =>
        createInstallation(db, a, { requestId: race, name }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results).toContainEqual({
      status: "rejected",
      reason: expect.any(InstallationConflictError),
    });
    const rows = await db.query(
      "SELECT id FROM installations WHERE project_id=$1",
      [a],
    );
    expect(rows.rowCount).toBe(4);
  } finally {
    try {
      await db.query("DELETE FROM installations WHERE project_id IN ($1,$2)", [
        a,
        b,
      ]);
      await db.query("DELETE FROM projects WHERE id IN ($1,$2)", [a, b]);
    } finally {
      await db.end();
    }
  }
});

test("T4 • valida entrada e restringe a origem ao laboratório", async () => {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL obrigatória");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const id = randomUUID();
  const requestId = randomUUID();
  try {
    await expect(createInstallation(db, id, { requestId })).resolves.toBeNull();
    await db.query("INSERT INTO projects VALUES ($1,'http://127.0.0.1:4500')", [
      id,
    ]);
    for (const input of [
      null,
      [],
      {},
      { requestId: "inválido" },
      { requestId, id },
      ...[null, 1, "  ", "a\0b", "a".repeat(81)].map((name) => ({
        requestId,
        name,
      })),
    ]) {
      await expect(createInstallation(db, id, input)).rejects.toThrow(
        TypeError,
      );
    }
    for (const origin of [
      "https://example.invalid:4567",
      "http://127.0.0.1.example.invalid:4567",
      "http://127.0.0.1:4567/",
      "http://127.0.0.1:0",
      "http://127.0.0.1:80",
      "http://127.0.0.1:65536",
      "http://127.0.0.1",
    ]) {
      await db.query("UPDATE projects SET original_origin=$2 WHERE id=$1", [
        id,
        origin,
      ]);
      await expect(
        createInstallation(db, id, { requestId }),
      ).resolves.toBeNull();
    }
    expect(
      (await db.query("SELECT id FROM installations WHERE project_id=$1", [id]))
        .rows,
    ).toHaveLength(0);
    await db.query(
      "UPDATE projects SET original_origin='http://127.0.0.1:8080' WHERE id=$1",
      [id],
    );
    const name = "á".repeat(80);
    await expect(
      createInstallation(db, id, { requestId, name: " " + name }),
    ).resolves.toMatchObject({ name });
  } finally {
    try {
      await db.query("DELETE FROM installations WHERE project_id=$1", [id]);
      await db.query("DELETE FROM projects WHERE id=$1", [id]);
    } finally {
      await db.end();
    }
  }
});
