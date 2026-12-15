import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { createApp } from "../apps/public/app.js";

const origin = "http://127.0.0.1:8080";

async function withListeners(
  run: (db: Pool, primary: string, alternate: string) => Promise<void>,
) {
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const api = await createApp(
    db,
    [origin],
    (event, header) => header === origin && event.origin === origin,
  );
  const second = createServer(api.routing);
  try {
    const host = "127.0.0.1";
    const first = await api.listen({ host, port: 0 });
    second.listen(0, host);
    await once(second, "listening");
    const { port } = second.address() as AddressInfo;
    const alternate = `http://${host}:${port}`;
    expect(alternate).not.toBe(first);
    const path = "/events";
    await run(db, first + path, alternate + path);
  } finally {
    if (second.listening)
      await new Promise<void>((resolve) => second.close(() => resolve()));
    await api.close();
    await db.end();
  }
}

async function post(url: string, data: object, header = origin) {
  const response = await fetch(url, {
    method: "POST",
    headers: { Origin: header, "Content-Type": "application/json" },
    body: JSON.stringify(data),
    redirect: "error",
  });
  await response.arrayBuffer();
  return response;
}

test("T3 • limite por IP compartilhado entre duas portas de loopback", async () => {
  await withListeners(async (_, primary, alternate) => {
    const urls = [
      primary,
      alternate,
      ...[primary, alternate].map(
        (url) => new URL("/v1/observations", url).href,
      ),
    ];
    for (let i = 0; i < 120; i++) {
      expect((await post(urls[i % urls.length], {})).status).toBe(400);
    }
    for (const url of urls) expect((await post(url, {})).status).toBe(429);
  });
}, 15000);

test("T3 • valida origem e deduplica observação e trabalho entre portas", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  await withListeners(async (db, primary, alternate) => {
    const project = crypto.randomUUID();
    const installationId = crypto.randomUUID();
    const payload = {
      installationId,
      eventId: crypto.randomUUID(),
      schemaVersion: 1,
      source: "runtime",
      artifactVersion: "1.1.0",
      context: "http",
      origin,
      pagePath: "/",
    };
    await db.query("INSERT INTO projects(id,original_origin) VALUES($1,$2)", [
      project,
      origin,
    ]);
    await db.query("INSERT INTO installations(id,project_id) VALUES($1,$2)", [
      installationId,
      project,
    ]);
    for (const url of [primary, alternate]) {
      const denied = await post(url, payload, "http://127.0.0.1:8081");
      expect(denied.status).toBe(403);
      expect(denied.headers.has("access-control-allow-origin")).toBe(false);
    }
    for (const url of [
      alternate,
      primary,
      new URL("/v1/observations", primary).href,
    ]) {
      const accepted = await post(url, payload);
      expect(accepted.status).toBe(202);
      expect(accepted.headers.get("access-control-allow-origin")).toBe(origin);
    }
    expect(
      (await post(primary, { ...payload, pagePath: "/vendas" })).status,
    ).toBe(409);
    const result = await db.query(
      `SELECT
         (SELECT count(*)::int FROM observations WHERE installation_id=$1) AS observations,
         (SELECT count(*)::int FROM jobs WHERE installation_id=$1) AS jobs`,
      [installationId],
    );
    expect(result.rows[0]).toEqual({ observations: 1, jobs: 1 });
  });
}, 15000);
