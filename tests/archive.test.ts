import { createPage } from "../apps/admin/pages.js";
import { createInstallation } from "../apps/admin/installations.js";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { setArchived } from "../apps/admin/archive.js";
import { ProjectConflictError, updateProject } from "../apps/admin/projects.js";

test("T4 • arquivamento valida ID e campos próprios antes de consultar o banco", async () => {
  const db = new Pool();
  await db.end();
  const id = randomUUID();
  const revision = randomUUID();
  const valid = { revision, archived: true };
  expect(await setArchived(db, "inválido", valid)).toBeNull();
  for (const input of [
    null,
    [],
    "true",
    {},
    { revision },
    { archived: true },
    { ...valid, revision: "abc" },
    { ...valid, revision: [revision] },
    { revision, archived: "false" },
    { revision, archived: 0 },
    { ...valid, alertsPaused: false },
    Object.create(valid),
  ]) {
    await expect(setArchived(db, id, input)).rejects.toThrow(TypeError);
  }
});

test("T4 • arquivar e restaurar preservam pausa, vínculos e outro projeto", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const id = randomUUID();
  const other = randomUUID();
  const installation = randomUUID();
  async function read(project: string) {
    const result = await db.query("SELECT * FROM projects WHERE id=$1", [
      project,
    ]);
    return result.rows[0];
  }
  try {
    await db.query(
      `INSERT INTO projects(id,name,original_origin,alerts_paused)
       VALUES ($1,'Teste','http://127.0.0.1:8001',true),
              ($2,'Teste','http://127.0.0.1:8002',false)`,
      [id, other],
    );
    await db.query("INSERT INTO installations(id,project_id) VALUES($1,$2)", [
      installation,
      id,
    ]);
    const before = await read(id);
    const untouched = await read(other);
    expect(before.archived).toBe(false);
    const input = { revision: before.revision, archived: true };
    expect(await setArchived(db, randomUUID(), input)).toBeNull();
    await expect(
      setArchived(db, id, { ...input, archived: false }),
    ).rejects.toThrow(ProjectConflictError);

    const results = await Promise.allSettled([
      setArchived(db, id, input),
      setArchived(db, id, input),
    ]);
    const saved = await read(id);
    expect(saved.revision).not.toBe(before.revision);
    expect(saved).toEqual({
      ...before,
      archived: true,
      revision: saved.revision,
    });
    expect(results).toEqual(
      expect.arrayContaining([
        {
          status: "fulfilled",
          value: { id, archived: true, revision: saved.revision },
        },
        { status: "rejected", reason: expect.any(ProjectConflictError) },
      ]),
    );
    await expect(
      setArchived(db, id, { revision: before.revision, archived: false }),
    ).rejects.toThrow(ProjectConflictError);
    await expect(
      updateProject(db, id, {
        revision: before.revision,
        name: "Edição",
        description: "",
      }),
    ).rejects.toThrow(ProjectConflictError);
    expect(await read(other)).toEqual(untouched);

    const restored = await setArchived(db, id, {
      revision: saved.revision,
      archived: false,
    });
    expect(restored).toEqual({
      id,
      revision: expect.any(String),
      archived: false,
    });
    expect(restored?.revision).not.toBe(saved.revision);
    expect(await read(id)).toEqual({ ...before, revision: restored?.revision });
    expect(await read(other)).toEqual(untouched);
    expect(
      (
        await db.query("SELECT project_id FROM installations WHERE id=$1", [
          installation,
        ])
      ).rows,
    ).toEqual([{ project_id: id }]);
  } finally {
    try {
      await db.query("DELETE FROM installations WHERE id=$1", [installation]);
      await db.query("DELETE FROM projects WHERE id IN ($1,$2)", [id, other]);
    } finally {
      await db.end();
    }
  }
});

test.each(["page", "installation"])(
  "T4 • cadastro concorrente %s aguarda decisão de arquivamento",
  async (kind) => {
    if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
    const db = new Pool({ connectionString: process.env.DATABASE_URL });
    const lock = await db.connect();
    const id = randomUUID();
    try {
      await db.query(
        "INSERT INTO projects(id,original_origin) VALUES($1,'http://127.0.0.1:5555')",
        [id],
      );
      await lock.query("BEGIN");
      const {
        rows: [owner],
      } = await lock.query(
        "UPDATE projects SET archived=true WHERE id=$1 RETURNING pg_backend_pid() AS pid",
        [id],
      );
      const pending =
        kind === "page"
          ? createPage(db, id, { path: "/" })
          : createInstallation(db, id, { requestId: randomUUID() });
      await expect
        .poll(
          async () =>
            (
              await db.query(
                "SELECT EXISTS (SELECT FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))) AS waiting",
                [owner.pid],
              )
            ).rows[0].waiting,
          { timeout: 3000 },
        )
        .toBe(true);
      await lock.query("COMMIT");
      expect(await pending).toBeNull();
    } finally {
      await lock.query("ROLLBACK");
      lock.release();
      await db.query("DELETE FROM pages WHERE project_id=$1", [id]);
      await db.query("DELETE FROM installations WHERE project_id=$1", [id]);
      await db.query("DELETE FROM projects WHERE id=$1", [id]);
      await db.end();
    }
  },
);
