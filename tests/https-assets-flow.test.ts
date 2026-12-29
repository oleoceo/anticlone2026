import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { get } from "node:https";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";
import { startHttpsFixture } from "./https-fixture.js";

type Fixture = Awaited<ReturnType<typeof startHttpsFixture>>;

// The shared probe decodes UTF-8. Compare the actual TLS response bytes here.
function download(site: Fixture, path: string) {
  return new Promise<{ status?: number; type?: string; bytes: Buffer }>(
    (resolve, reject) => {
      get(
        {
          host: "127.0.0.1",
          port: new URL("https://" + site.authority).port,
          path,
          agent: false,
          servername: site.name,
          headers: { host: site.authority },
          ca: site.cert,
          rejectUnauthorized: true,
          signal: AbortSignal.timeout(3000),
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk: Buffer) => chunks.push(chunk));
          res.once("error", reject);
          res.once("end", () =>
            resolve({
              status: res.statusCode,
              type: res.headers["content-type"],
              bytes: Buffer.concat(chunks),
            }),
          );
        },
      ).once("error", reject);
    },
  );
}

test("T5 • dois destinos HTTPS locais entregam os bytes das quatro versões autorizadas", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const manifest = JSON.parse(
      await readFile("dist/browser/integrity.json", "utf8"),
    );
    const assets = new Map<string, { bytes: Buffer; sha256: string }>();
    for (const part of ["bootstrap", "legacy"]) {
      for (const version of ["1.0.0", "1.1.0"]) {
        const file = part + "/v" + version + ".js";
        assets.set("/assets/" + file, {
          bytes: await readFile("dist/browser/" + file),
          sha256: manifest[part][version],
        });
      }
    }
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    async function destination(name: string, upstream: string) {
      expect(upstream).toMatch(/^http:\/\/127\.0\.0\.1:[0-9]+$/);
      const forwarded: string[] = [];
      const site = await startHttpsFixture(name, cleanup, async (req, res) => {
        if (req.method !== "GET" || !req.url || !assets.has(req.url)) {
          res.writeHead(403).end();
          return;
        }
        forwarded.push(req.url);
        const reply = await fetch(upstream + req.url, {
          redirect: "error",
          signal: AbortSignal.timeout(2000),
        });
        const bytes = Buffer.from(await reply.arrayBuffer());
        res
          .writeHead(reply.status, {
            "content-type": reply.headers.get("content-type") ?? "",
          })
          .end(bytes);
      });
      return { ...site, forwarded };
    }
    const first = await destination("first.example.test", local.urls[0]);
    const second = await destination("second.example.test", local.urls[1]);
    const path = "/assets/bootstrap/v1.1.0.js";
    async function verify(site: Fixture) {
      for (const [route, expected] of assets) {
        const response = await download(site, route);
        expect(response.status).toBe(200);
        expect(response.type).toMatch(/^text\/javascript(?:;|$)/i);
        expect(response.bytes.equals(expected.bytes)).toBe(true);
        expect(createHash("sha256").update(response.bytes).digest("hex")).toBe(
          expected.sha256,
        );
      }
    }
    for (const [site, other] of [
      [first, second],
      [second, first],
    ]) {
      for (const denied of [
        "/projects",
        "/session",
        "/report",
        "/events",
        "/assets/legacy/v2.0.0.js",
        path + "?x=1",
      ]) {
        expect((await site.probe(denied)).status).toBe(403);
      }
      expect(
        (await site.probe(path, { authority: other.authority })).status,
      ).toBe(403);
      expect((await site.probe(path, { method: "POST" })).status).toBe(403);
      expect(site.forwarded).toEqual([]);
      await verify(site);
      expect(site.forwarded).toEqual([...assets.keys()]);
    }
    await first.stop();
    await verify(second);
    expect(first.forwarded).toEqual([...assets.keys()]);
    expect(second.forwarded).toEqual([...assets.keys(), ...assets.keys()]);
  } finally {
    await closeResources(cleanup);
  }
}, 15000);
