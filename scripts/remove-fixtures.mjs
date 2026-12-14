import assert from "node:assert/strict";
import { Pool } from "pg";
import { deleteProject } from "../dist/apps/admin/delete-project.js";
import { deletePage } from "../dist/apps/admin/delete-page.js";

// Only synthetic fixtures created by check.sh in its disposable container.
const connectionString = process.env.DATABASE_URL;
if (
  !/^postgresql:\/\/postgres:[0-9a-f]{40}@127\.0\.0\.1:[0-9]{1,5}\/postgres$/.test(
    connectionString,
  )
)
  throw Error("Banco de teste inválido.");
const db = new Pool({ connectionString });
const project = "a1350000-0000-4000-8000-000000000001";
const owner = "c1350000-0000-4000-8000-000000000001";
const page = "b1350000-0000-4000-8000-000000000001";
const lab = "53000000-0000-4000-8000-000000000153";
async function generation() {
  const { rows } = await db.query(
    "SELECT generation FROM public.recovery_generation",
  );
  assert.equal(rows.length, 1);
  return rows[0].generation;
}
try {
  const fixtures = await db.query(
    `SELECT id FROM projects WHERE (id=$1 AND name='Projeto A T6' AND original_origin='http://127.0.0.1:53135')
    OR (id=$2 AND name='Projeto B T6' AND original_origin='http://127.0.0.1:53136')`,
    [project, owner],
  );
  assert.equal(fixtures.rowCount, 2);
  const jobs =
    await db.query(`SELECT count(DISTINCT left(event_id::text,8))::int AS scopes FROM public.jobs
    WHERE left(event_id::text,8) IN ('a1350000','b1350000')`);
  assert.equal(jobs.rows[0].scopes, 2);
  const initial = await generation();
  assert.equal(
    await deleteProject(
      db,
      project,
      { confirmId: project, revision: "a1350000-0000-4000-8000-000000000002" },
      lab,
    ),
    true,
  );
  const intermediate = await generation();
  assert.notEqual(initial, intermediate);
  assert.equal(
    await deletePage(
      db,
      owner,
      page,
      { confirmId: page, revision: "b1350000-0000-4000-8000-000000000002" },
      lab,
    ),
    true,
  );
  assert.notEqual(intermediate, await generation());
} finally {
  await db.end();
}
