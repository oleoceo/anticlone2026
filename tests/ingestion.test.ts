import Fastify from "fastify";
import { expect, test } from "vitest";
import { Pool } from "pg";
import { chromium } from "@playwright/test";
import { createApp } from "../apps/public/app.js";

test("T1 • navegador, fila e concorrência em banco descartável", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const site = Fastify();
  site.get("/", async (_, reply) =>
    reply.type("text/html").send("<title>Cópia local</title>"),
  );
  const copy = await site.listen({ host: "127.0.0.1", port: 0 });
  const app = await createApp(db, [copy]);
  const project = crypto.randomUUID();
  const installationId = crypto.randomUUID();
  const endpoint = "/v1/observations";
  const payload = {
    installationId,
    eventId: crypto.randomUUID(),
    schemaVersion: 1,
    source: "legacy",
    artifactVersion: "1.0.0",
    context: "https",
    origin: "https://copy.test",
  };
  const send = (data: object) =>
    app.inject({ method: "POST", url: endpoint, payload: data });
  try {
    await db.query("INSERT INTO projects(id,original_origin) VALUES($1,$2)", [
      project,
      "https://original.test",
    ]);
    await db.query("INSERT INTO installations(id,project_id) VALUES($1,$2)", [
      installationId,
      project,
    ]);
    const url = await app.listen({ host: "127.0.0.1", port: 0 });
    const denied = await app.inject({
      method: "OPTIONS",
      url: endpoint,
      headers: {
        origin: "https://outside.test",
        "access-control-request-method": "POST",
      },
    });
    expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
    const results = await Promise.all(
      Array.from({ length: 20 }, () => send(payload)),
    );
    expect(results.map((r) => r.statusCode)).toEqual(Array(20).fill(202));
    expect(
      (await send({ ...payload, origin: "https://other.test" })).statusCode,
    ).toBe(409);
    expect(
      (await send({ ...payload, installationId: crypto.randomUUID() }))
        .statusCode,
    ).toBe(400);
    expect(
      (await send({ ...payload, extra: "x".repeat(5000) })).statusCode,
    ).toBe(413);
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.goto(copy);
      expect(
        await page.evaluate(
          async ({ url, data }) =>
            (
              await fetch(url + "/v1/observations", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data),
              })
            ).status,
          { url, data: payload },
        ),
      ).toBe(202);
    } finally {
      await browser.close();
    }
    for (const table of ["observations", "jobs"])
      expect(
        (
          await db.query(
            "SELECT count(*)::int AS n FROM " +
              table +
              " WHERE installation_id=$1",
            [installationId],
          )
        ).rows[0].n,
      ).toBe(1);
    for (let i = 0; i < 120; i++) await send(payload);
    expect((await send(payload)).statusCode).toBe(429);
  } finally {
    await site.close();
    await app.close();
    await db.end();
  }
}, 30000);
