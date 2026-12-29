import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { createApp } from "../apps/public/app.js";
import { closeResources } from "./close-resources.js";
import { startHttpsFixture } from "./https-fixture.js";

test("T5 • POST HTTPS sintético isola a ingestão e não duplica a fila", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  const project = randomUUID();
  const installation = randomUUID();
  const sibling = randomUUID();
  // TLS terminates at the fixture. The two page origins remain HTTP loopback.
  const original = "http://127.0.0.1:49154";
  const copy = "http://127.0.0.1:49155";
  try {
    await db.query("INSERT INTO projects(id,original_origin) VALUES($1,$2)", [
      project,
      original,
    ]);
    cleanup.unshift(() =>
      db.query("DELETE FROM projects WHERE id=$1", [project]),
    );
    await db.query(
      "INSERT INTO installations(id,project_id) VALUES($1,$3),($2,$3)",
      [installation, sibling, project],
    );
    cleanup.unshift(() =>
      db.query("DELETE FROM installations WHERE project_id=$1", [project]),
    );
    cleanup.unshift(() =>
      db.query("DELETE FROM observations WHERE installation_id IN ($1,$2)", [
        installation,
        sibling,
      ]),
    );
    const api = await createApp(db, { project, installation, original, copy });
    cleanup.unshift(() => api.close());
    const upstream = await api.listen({ host: "127.0.0.1", port: 0 });
    let forwarded = 0;
    const { probe } = await startHttpsFixture(
      "events.example.test",
      cleanup,
      async (req, res) => {
        if (
          req.method !== "POST" ||
          req.url !== "/events" ||
          req.headers["content-type"] !== "application/json"
        ) {
          res.writeHead(403).end();
          return;
        }
        let body = "";
        req.setEncoding("utf8");
        for await (const part of req) {
          body += part;
          if (Buffer.byteLength(body) > 4096) {
            res.writeHead(413).end();
            return;
          }
        }
        // Preserve the caller's Origin for the scoped application to validate.
        forwarded++;
        const reply = await fetch(upstream + "/events", {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(2000),
          headers: {
            "content-type": "application/json",
            ...(req.headers.origin ? { origin: req.headers.origin } : {}),
          },
          body,
        });
        res
          .writeHead(reply.status, { "content-type": "application/json" })
          .end(await reply.text());
      },
    );
    const payload = {
      schemaVersion: 1,
      eventId: randomUUID(),
      installationId: installation,
      source: "runtime",
      artifactVersion: "1.1.0",
      context: "http",
      origin: copy,
    };
    const event = { ...payload, sessionId: randomUUID() };
    const options = { method: "POST", origin: copy, json: event };
    for (const path of [
      "/projects",
      "/report",
      "/session",
      "/events?x=1",
      "/v1/observations",
    ]) {
      expect((await probe(path)).status).toBe(403);
      expect((await probe(path, options)).status).toBe(403);
    }
    expect(
      (await probe("/events", { ...options, authority: "other.example.test" }))
        .status,
    ).toBe(403);
    expect(forwarded).toBe(0);

    const other = "http://127.0.0.1:49156";
    for (const invalid of [
      { origin: null, json: event },
      { origin: original, json: event },
      { origin: other, json: { ...event, origin: other } },
      { origin: copy, json: { ...event, installationId: sibling } },
    ]) {
      const response = await probe("/events", { ...options, ...invalid });
      expect(response.status).toBe(403);
      expect(JSON.parse(response.body)).toEqual({ error: "outside_lab" });
    }
    async function snapshot() {
      const observations = await db.query(
        `SELECT o.payload,j.id,j.status,s.origin AS linked_origin FROM observations o
         LEFT JOIN jobs j USING(installation_id,source,event_id)
         LEFT JOIN active_session_links s ON s.installation_id=o.installation_id
            AND s.origin=o.payload->>'origin' AND s.session_hash=o.session_hash
         WHERE o.installation_id IN ($1,$2)`,
        [installation, sibling],
      );
      const links = await db.query(
        `SELECT installation_id,origin,expires_at::text FROM active_session_links WHERE project_id=$1`,
        [project],
      );
      return { events: observations.rows, links: links.rows };
    }
    expect(await snapshot()).toEqual({ events: [], links: [] });
    async function send() {
      const response = await probe("/events", options);
      expect(response.status).toBe(202);
      expect(JSON.parse(response.body)).toEqual({ accepted: true });
    }
    await send();
    const saved = await snapshot();
    expect(saved).toEqual({
      events: [
        {
          payload,
          id: expect.any(String),
          status: "pending",
          linked_origin: copy,
        },
      ],
      links: [
        {
          installation_id: installation,
          origin: copy,
          expires_at: expect.any(String),
        },
      ],
    });
    await send();
    expect(await snapshot()).toEqual(saved);
    const conflict = await probe("/events", {
      ...options,
      json: { ...event, artifactVersion: "1.0.0" },
    });
    expect(conflict.status).toBe(409);
    expect(JSON.parse(conflict.body)).toEqual({ error: "event_conflict" });
    expect(await snapshot()).toEqual(saved);
  } finally {
    await closeResources(cleanup);
  }
}, 15000);
