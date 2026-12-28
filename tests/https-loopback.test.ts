import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, request } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { createApp } from "../apps/public/app.js";
import { closeResources } from "./close-resources.js";

const host = "127.0.0.1";

async function certificate(name: string) {
  const dir = await mkdtemp(join(tmpdir(), "https-loopback-"));
  try {
    await writeFile(
      join(dir, "fixture.cnf"),
      "[req]\ndistinguished_name = dn\n[dn]\nCN = Common Name\n",
    );
    execFileSync(
      "openssl",
      [
        "req",
        "-config",
        "fixture.cnf",
        "-x509",
        "-newkey",
        "ec",
        "-pkeyopt",
        "ec_paramgen_curve:prime256v1",
        "-nodes",
        "-days",
        "1",
        "-subj",
        "/CN=" + name,
        "-addext",
        "subjectAltName=DNS:" + name,
        "-addext",
        "basicConstraints=critical,CA:TRUE",
        "-keyout",
        "key.pem",
        "-out",
        "cert.pem",
      ],
      { cwd: dir, stdio: "ignore", timeout: 5000 },
    );
    return {
      key: await readFile(join(dir, "key.pem")),
      cert: await readFile(join(dir, "cert.pem")),
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("T5 • TLS local autentica a ingestão e limita o proxy às sondas", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const project = randomUUID(),
    installation = randomUUID();
  const original = "http://127.0.0.1:49152";
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    await db.query("INSERT INTO projects(id,original_origin) VALUES($1,$2)", [
      project,
      original,
    ]);
    cleanup.unshift(() =>
      db.query("DELETE FROM projects WHERE id=$1", [project]),
    );
    await db.query("INSERT INTO installations(id,project_id) VALUES($1,$2)", [
      installation,
      project,
    ]);
    cleanup.unshift(() =>
      db.query("DELETE FROM installations WHERE id=$1", [installation]),
    );
    const api = await createApp(db, {
      project,
      installation,
      original,
      copy: "http://127.0.0.1:49153",
    });
    cleanup.unshift(() => api.close());
    await api.ready();
    const first = await startProxy("first.example.test", api, cleanup);
    const second = await startProxy("second.example.test", api, cleanup);
    expect(first.cert.equals(second.cert)).toBe(false);
    for (const [current, other] of [
      [first, second],
      [second, first],
    ]) {
      const { probe, forwarded } = current;
      await expect(
        probe("/live", { servername: other.name }),
      ).rejects.toMatchObject({ code: "ERR_TLS_CERT_ALTNAME_INVALID" });
      await expect(probe("/live", { ca: null })).rejects.toMatchObject({
        code: "DEPTH_ZERO_SELF_SIGNED_CERT",
      });
      await expect(probe("/ready", { ca: other.cert })).rejects.toMatchObject({
        code: "DEPTH_ZERO_SELF_SIGNED_CERT",
      });
      for (const path of [
        "/projects",
        "/report",
        "/events",
        "/v1/observations",
        "/ready?x=1",
        "/live/",
        "/projects/../live",
      ]) {
        expect((await probe(path)).status).toBe(403);
      }
      for (const options of [
        { method: "POST" },
        { method: "HEAD" },
        { authority: other.authority },
        { origin: "https://" + other.authority },
      ]) {
        expect((await probe("/live", options)).status).toBe(403);
      }
      expect(forwarded).toEqual([]);
      await current.health("/live", 200, { live: true });
      const direct = await probe("/ready", { origin: null });
      expect(direct.status).toBe(200);
      expect(JSON.parse(direct.body)).toEqual({ ready: true });
      await current.health("/ready", 200, { ready: true });
      expect(forwarded).toEqual(["/live", "/ready", "/ready"]);
    }
    await first.stop();
    await second.health("/ready", 200, { ready: true });
    await db.query("UPDATE projects SET archived=true WHERE id=$1", [project]);
    await second.health("/ready", 503, { ready: false });
    await second.health("/live", 200, { live: true });
    expect(first.forwarded).toEqual(["/live", "/ready", "/ready"]);
    expect(second.forwarded).toEqual([
      "/live",
      "/ready",
      "/ready",
      "/ready",
      "/ready",
      "/live",
    ]);
  } finally {
    await closeResources(cleanup);
  }
}, 15000);

async function startProxy(
  name: string,
  api: Awaited<ReturnType<typeof createApp>>,
  cleanup: Array<() => Promise<unknown>>,
) {
  const tls = await certificate(name);
  const forwarded: string[] = [];
  let authority = "";
  const proxy = createServer(tls, (req, res) => {
    if (
      req.headers.host !== authority ||
      (req.headers.origin !== undefined &&
        req.headers.origin !== "https://" + authority) ||
      req.method !== "GET" ||
      (req.url !== "/live" && req.url !== "/ready")
    ) {
      res.writeHead(403).end();
      return;
    }
    // Only pass the exact health path to Fastify, never client headers or a target URL.
    forwarded.push(req.url);
    void api.inject({ method: "GET", url: req.url }).then(
      (reply) =>
        res
          .writeHead(reply.statusCode, { "content-type": "application/json" })
          .end(reply.body),
      () => res.writeHead(502).end(),
    );
  });
  async function stop() {
    if (!proxy.listening) return;
    const closed = once(proxy, "close");
    proxy.close();
    proxy.closeAllConnections();
    await closed;
  }
  cleanup.unshift(stop);
  proxy.listen(0, host);
  await once(proxy, "listening");
  const { port } = proxy.address() as AddressInfo;
  authority = name + ":" + port;

  function probe(
    path: string,
    options: {
      method?: string;
      servername?: string;
      ca?: Buffer | null;
      authority?: string;
      origin?: string | null;
    } = {},
  ) {
    return new Promise<{ status: number | undefined; body: string }>(
      (resolve, reject) => {
        const req = request(
          {
            host,
            port,
            path,
            agent: false,
            method: options.method ?? "GET",
            servername: options.servername ?? name,
            ca: options.ca === null ? undefined : (options.ca ?? tls.cert),
            rejectUnauthorized: true,
            signal: AbortSignal.timeout(3000),
            headers: {
              host: options.authority ?? authority,
              ...(options.origin === null
                ? {}
                : { origin: options.origin ?? "https://" + authority }),
            },
          },
          (res) => {
            let body = "";
            res.setEncoding("utf8");
            res.on("data", (chunk) => {
              body += chunk;
            });
            res.once("error", reject);
            res.once("end", () => resolve({ status: res.statusCode, body }));
          },
        );
        req.once("error", reject);
        req.end();
      },
    );
  }
  async function health(path: string, status: number, expected: object) {
    const result = await probe(path);
    expect(result.status).toBe(status);
    expect(JSON.parse(result.body)).toEqual(expected);
  }
  return { name, authority, cert: tls.cert, probe, health, forwarded, stop };
}
