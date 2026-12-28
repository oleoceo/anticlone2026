import { randomUUID } from "node:crypto";
import { startAdmin } from "../apps/admin/server.js";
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
    const { app, key, url } = await startAdmin(db, null);
    try {
      const headers = { host: new URL(url).host, origin: url };
      const login = await app.inject({
        method: "POST",
        url: "/session",
        headers,
        payload: { key },
      });
      expect(login.statusCode).toBe(204);
      const session = {
        ...headers,
        cookie: login.headers["set-cookie"]!.toString().split(";")[0],
      };
      const report = await app.inject({ url: "/report", headers: session });
      const auth = { ...session, "x-csrf-token": report.json().csrf };
      const path = `/projects/${project}/installations/${id}/endpoints/https-plan`;
      const post = (payload: object, suffix = "") =>
        app.inject({
          method: "POST",
          url: path + suffix,
          headers: auth,
          payload,
        });
      for (const [field, change] of [
        ["first", { first: data.first + "/../private" }],
        ["second", { second: "https://example.999" }],
        ["both", { second: "https://FIRST.example.test:443/" }],
        ["plan", { extra: 1 }],
        ["plan", { revision: "invalid" }],
        ["plan", { unexpected: true }],
      ] as const) {
        const input = { ...saved, ...change };
        await expect(savePlan(db, project, id, input)).rejects.toBeInstanceOf(
          TypeError,
        );
        const response = await post(input);
        expect(response.statusCode).toBe(400);
        expect(response.json()).toEqual({ error: "invalid_https_plan", field });
      }
      const query = await post(data, "?extra=1");
      expect(query.statusCode).toBe(400);
      expect(query.json()).toEqual({
        error: "invalid_https_plan",
        field: "plan",
      });
      expect((await post(data)).statusCode).toBe(409);
    } finally {
      await app.close();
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
    // Race two editors on the sibling, first without a revision, then with
    // the same persisted revision. Never assume which transaction wins.
    let revision: string | null = null;
    for (const phase of ["create", "edit"]) {
      const drafts = ["alpha", "beta"].map((name) => ({
        ...data,
        revision,
        first: `https://${name}.example.test/${phase}/first`,
        second: `https://${name}.example.test/${phase}/second`,
      }));
      const results = await Promise.allSettled(
        drafts.map((draft) => savePlan(db, project, sibling, draft)),
      );
      const winner = results.findIndex((r) => r.status === "fulfilled");
      expect(winner).toBeGreaterThanOrEqual(0);
      expect(results[1 - winner]).toMatchObject({
        status: "rejected",
        reason: expect.any(PlanConflict),
      });
      const result = results[winner];
      if (result.status !== "fulfilled" || !result.value)
        throw Error("Cadastro ausente");
      expect(result.value).toEqual({
        ...drafts[winner],
        revision: expect.any(String),
      });
      expect(result.value.revision).not.toBe(revision);
      expect(await readPlan(db, project, sibling)).toEqual(result.value);
      expect(await readPlan(db, project, id)).toEqual(normalized);
      revision = result.value.revision;
    }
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
