import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { readPlan, savePlan, PlanConflict } from "../apps/admin/https-plan.js";
test("T3 • destinos privados respeitam instalação, revisão, arquivo e exclusão", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const project = randomUUID(),
    id = randomUUID(),
    sibling = randomUUID();
  const data = {
    first: "https://first.example.test",
    second: "https://second.example.test",
    main: 2,
    extra: 2,
    shared: true,
    revision: null,
  };
  try {
    await db.query(
      "INSERT INTO projects(id,original_origin) VALUES($1,'https://external.example.test')",
      [project],
    );
    await db.query(
      "INSERT INTO installations(id,project_id) VALUES($1,$3),($2,$3)",
      [id, sibling, project],
    );
    expect(await readPlan(db, project, id)).toBeNull();
    expect(await savePlan(db, project, id, data)).toBeNull();
    await db.query(
      "UPDATE projects SET original_origin='http://127.0.0.1:49152' WHERE id=$1",
      [project],
    );
    const saved = await savePlan(db, project, id, data);
    expect(saved).toMatchObject({ main: 2, extra: 2, first: data.first + "/" });
    expect(await readPlan(db, project, sibling)).toMatchObject({
      first: "",
      revision: null,
    });
    await expect(savePlan(db, project, id, data)).rejects.toBeInstanceOf(
      PlanConflict,
    );
    const host = [
      "a".repeat(63),
      "b".repeat(63),
      "c".repeat(63),
      "d".repeat(56),
      "test",
    ].join(".");
    expect(host.length).toBe(253);
    for (const address of [
      data.first + "/site/../outro",
      data.first + "/./",
      data.first + "/site/..",
      data.first + "/site/.",
      data.first + "/%2e%2e/outro",
      "https://" + host + "x/",
    ]) {
      for (const field of ["first", "second"]) {
        await expect(
          savePlan(db, project, id, { ...saved, [field]: address }),
        ).rejects.toBeInstanceOf(TypeError);
      }
    }
    expect(await readPlan(db, project, id)).toEqual(saved);
    const normalized = await savePlan(db, project, id, {
      ...saved,
      first: "https://" + host + "/",
      second: "https://SECOND.example.test:443/.well-known/site..v2",
    });
    expect(normalized).toMatchObject({
      first: "https://" + host + "/",
      second: data.second + "/.well-known/site..v2",
    });
    await db.query("UPDATE projects SET archived=true WHERE id=$1", [project]);
    expect(await savePlan(db, project, id, saved)).toBeNull();
    expect(await readPlan(db, project, id)).toEqual(normalized);
    await db.query("DELETE FROM installations WHERE id=$1", [id]);
    expect(
      (
        await db.query(
          "SELECT FROM installation_https WHERE installation_id=$1",
          [id],
        )
      ).rowCount,
    ).toBe(0);
  } finally {
    await db.query("DELETE FROM installations WHERE project_id=$1", [project]);
    await db.query("DELETE FROM projects WHERE id=$1", [project]);
    await db.end();
  }
});
