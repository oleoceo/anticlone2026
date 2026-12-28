import { once } from "node:events";
import { connect } from "node:net";
import { readFile } from "node:fs/promises";
import Fastify from "fastify";
import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { test, expect } from "vitest";
import { createApp } from "../apps/public/app.js";
import { closeResources } from "./close-resources.js";

test("T5 • ingestão local recebe Runtime e Legacy em duas origens e isola as sessões", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  const project = crypto.randomUUID(),
    installation = crypto.randomUUID();
  const listen = { host: "127.0.0.1", port: 0 };
  try {
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    async function site() {
      // Chromium can preconnect without sending a request. A bare TCP socket
      // must not keep this fixture alive while the browser is still open.
      const server = Fastify({ forceCloseConnections: true });
      let idle: ReturnType<typeof connect> | undefined = undefined;
      cleanup.unshift(async () => {
        let timer: NodeJS.Timeout | undefined;
        try {
          await Promise.race([
            server.close(),
            new Promise<never>((_, reject) => {
              timer = setTimeout(
                () => reject(Error("Site sintético não encerrou em 5 s.")),
                5000,
              );
            }),
          ]);
        } finally {
          clearTimeout(timer);
          idle?.destroy();
        }
      });
      server.get("/", async (_, reply) =>
        reply.type("text/html").send("<title>Teste local</title>"),
      );
      for (const name of ["bootstrap", "legacy"]) {
        const script = await readFile("dist/browser/" + name + "/v1.1.0.js");
        server.get("/" + name + ".js", async (_, reply) =>
          reply.type("text/javascript").send(script),
        );
      }
      const url = await server.listen(listen);
      idle = connect(Number(new URL(url).port), listen.host);
      await once(idle, "connect");
      return url;
    }
    const original = await site(),
      copy = await site();
    await db.query("INSERT INTO projects (id,original_origin) VALUES ($1,$2)", [
      project,
      original,
    ]);
    await db.query("INSERT INTO installations(id,project_id) VALUES($1,$2)", [
      installation,
      project,
    ]);
    const api = await createApp(db, { project, installation, original, copy });
    cleanup.unshift(() => api.close());
    const endpoint = (await api.listen(listen)) + "/events";
    for (const origin of [original, copy]) {
      await page.goto(origin);
      const accepted = ["runtime", "legacy"].map((source) =>
        page.waitForResponse(
          (r) =>
            r.url() === endpoint &&
            r.request().method() === "POST" &&
            r.request().postDataJSON().source === source,
        ),
      );
      const args = JSON.stringify([installation, endpoint, [original, copy]]);
      const [responses] = await Promise.all([
        Promise.all(accepted),
        page.addScriptTag({
          type: "module",
          content: `
      import {bootstrap} from "/bootstrap.js";
      import {legacy} from "/legacy.js";
      bootstrap(...${args});
      legacy(...${args});`,
        }),
      ]);
      for (const response of responses) {
        expect(response.status()).toBe(202);
        expect(await response.json()).toEqual({ accepted: true });
      }
    }
    const result = await db.query(
      `SELECT count(*)::int AS events,count(DISTINCT session_hash)::int AS sessions,
 count(DISTINCT payload->>'origin')::int AS origins,
 count(DISTINCT (payload->>'origin',session_hash))::int AS pairs,
 bool_or(session_hash IS NULL OR payload ? 'sessionId' OR payload ? 'pagePath') AS extra
 FROM observations WHERE installation_id=$1`,
      [installation],
    );
    expect(result.rows).toEqual([
      { events: 4, sessions: 2, origins: 2, pairs: 2, extra: false },
    ]);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
