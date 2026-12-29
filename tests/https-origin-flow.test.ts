import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import type { IncomingHttpHeaders } from "node:http";
import { request } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { closeResources } from "./close-resources.js";

const hosts = ["first.example.test", "second.example.test"];
const entry = "dist/apps/public/ingestion.js";
const original = "http://127.0.0.1:21054";
const copy = "http://127.0.0.1:21055";

async function certificate(dir: string) {
  await writeFile(
    join(dir, "fixture.cnf"),
    "[req]\ndistinguished_name=dn\n[dn]\nCN=Common Name\n",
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
      "/CN=" + hosts[0],
      "-addext",
      "subjectAltName=" + hosts.map((host) => "DNS:" + host).join(","),
      "-addext",
      "basicConstraints=critical,CA:TRUE",
      "-keyout",
      "key.pem",
      "-out",
      "cert.pem",
    ],
    { cwd: dir, stdio: "ignore", timeout: 5000 },
  );
  return readFile(join(dir, "cert.pem"));
}

function client(port: number, ca: Buffer, servername: string) {
  return function probe(
    path: string,
    { method = "GET", host = servername, origin = copy, body = "" } = {},
  ) {
    return new Promise<{
      status?: number;
      headers: IncomingHttpHeaders;
      bytes: Buffer;
    }>((resolve, reject) => {
      const req = request(
        {
          host: "127.0.0.1",
          port,
          ca,
          servername,
          rejectUnauthorized: true,
          agent: false,
          path,
          method,
          signal: AbortSignal.timeout(3000),
          headers: {
            host: host + ":" + port,
            origin,
            ...(method === "POST"
              ? { "content-type": "application/json" }
              : {}),
            ...(method === "OPTIONS"
              ? {
                  "access-control-request-method": "POST",
                  "access-control-request-headers": "content-type",
                }
              : {}),
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk: Buffer) => chunks.push(chunk));
          res.once("error", reject);
          res.once("end", () =>
            resolve({
              status: res.statusCode,
              headers: res.headers,
              bytes: Buffer.concat(chunks),
            }),
          );
        },
      );
      req.once("error", reject);
      req.end(body);
    });
  };
}

test("T5 • ingestão compilada serve dois hosts HTTPS em loopback e enfileira um evento por host", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  const project = randomUUID(),
    installation = randomUUID();
  try {
    const dir = await mkdtemp(join(tmpdir(), "https-origin-"));
    cleanup.unshift(() => rm(dir, { recursive: true, force: true }));
    const ca = await certificate(dir);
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
    cleanup.unshift(() =>
      db.query("DELETE FROM observations WHERE installation_id=$1", [
        installation,
      ]),
    );
    const env = {
      DATABASE_URL: process.env.DATABASE_URL,
      SERVICE_BINDING: JSON.stringify({
        project,
        installation,
        original,
        copy,
      }),
      INGESTION_INSTALLATION_ID: installation,
      INGESTION_COPY_ORIGIN: copy,
      INGESTION_PORT: "0",
      INGESTION_TLS_HOSTS: hosts.join(","),
      INGESTION_TLS_PORT: "0",
      INGESTION_TLS_CERT: join(dir, "cert.pem"),
      INGESTION_TLS_KEY: join(dir, "key.pem"),
    };
    function check(config: NodeJS.ProcessEnv, valid: boolean) {
      const result = spawnSync(process.execPath, [entry, "--check-config"], {
        env: config,
        encoding: "utf8",
        timeout: 5000,
        killSignal: "SIGKILL",
      });
      expect(result.status).toBe(valid ? 0 : 1);
      expect(result.stdout.trim()).toBe(valid ? "OK" : "");
      expect(result.stderr.trim()).toBe(
        valid ? "" : "Ingestão local indisponível.",
      );
    }
    check({ ...env, INGESTION_TLS_KEY: undefined }, false);
    check(
      { ...env, INGESTION_TLS_HOSTS: hosts[0] + ",outside.example.test" },
      false,
    );
    check(env, true);
    const child = spawn(process.execPath, [entry], {
      env,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const closed = once(child, "close");
    const lines = createInterface({ input: child.stdout });
    const startup = setTimeout(() => child.kill("SIGKILL"), 6000);
    cleanup.unshift(async () => {
      clearTimeout(startup);
      child.kill("SIGTERM");
      const deadline = setTimeout(() => child.kill("SIGKILL"), 4000);
      try {
        expect(await closed).toEqual([0, null]);
      } finally {
        clearTimeout(deadline);
        lines.close();
      }
    });
    const output = lines[Symbol.asyncIterator]();
    expect((await output.next()).value).toMatch(
      /^http:\/\/127\.0\.0\.1:[0-9]+$/,
    );
    const tls = (await output.next()).value;
    expect(tls).toMatch(/^[1-9][0-9]{0,4}$/);
    clearTimeout(startup);
    const rows = async () =>
      (
        await db.query(
          `SELECT o.event_id,o.payload->>'origin' AS origin,j.status FROM observations o
      LEFT JOIN jobs j USING(installation_id,source,event_id) WHERE o.installation_id=$1 ORDER BY o.event_id`,
          [installation],
        )
      ).rows;
    const saved: Array<{ event_id: string; origin: string; status: string }> =
      [];
    for (const [index, host] of hosts.entries()) {
      const probe = client(Number(tls), ca, host);
      const asset = "/assets/bootstrap/v1.1.0.js";
      for (const path of [
        "/projects",
        "/report",
        "/session",
        "/live",
        "/ready",
        asset + "?extra=1",
      ]) {
        expect((await probe(path)).status).toBe(403);
      }
      const other = hosts[1 - index];
      const foreign = "http://127.0.0.1:21056";
      expect((await probe(asset, { host: other })).status).toBe(403);
      expect((await probe(asset, { origin: foreign })).status).toBe(403);
      for (const part of ["bootstrap", "legacy"]) {
        for (const version of ["1.0.0", "1.1.0"]) {
          const file = part + "/v" + version + ".js";
          const response = await probe("/assets/" + file);
          expect(response.status).toBe(200);
          expect(response.headers["content-type"]).toMatch(
            /^text\/javascript(?:;|$)/i,
          );
          expect(response.headers["access-control-allow-origin"]).toBe(copy);
          expect(response.headers["x-content-type-options"]).toBe("nosniff");
          expect(
            response.bytes.equals(await readFile("dist/browser/" + file)),
          ).toBe(true);
        }
      }
      const preflight = await probe("/events", { method: "OPTIONS" });
      expect(preflight.status).toBe(204);
      expect(preflight.headers["access-control-allow-origin"]).toBe(copy);
      expect(preflight.headers["access-control-allow-methods"]).toMatch(/POST/);
      expect(preflight.headers["access-control-allow-headers"]).toMatch(
        /content-type/i,
      );
      const eventId = randomUUID();
      const post = {
        method: "POST",
        body: JSON.stringify({
          schemaVersion: 1,
          eventId,
          installationId: installation,
          source: "runtime",
          artifactVersion: "1.1.0",
          context: "http",
          origin: copy,
          sessionId: randomUUID(),
        }),
      };
      expect((await probe("/events", { ...post, host: other })).status).toBe(
        403,
      );
      expect(
        (await probe("/events", { ...post, origin: foreign })).status,
      ).toBe(403);
      expect(
        (await probe("/events", { method: "POST", body: "x".repeat(4097) }))
          .status,
      ).toBe(413);
      expect(await rows()).toEqual(saved);
      const accepted = await probe("/events", post);
      expect(accepted.status).toBe(202);
      expect(accepted.headers["access-control-allow-origin"]).toBe(copy);
      expect(JSON.parse(accepted.bytes.toString())).toEqual({ accepted: true });
      saved.push({ event_id: eventId, origin: copy, status: "pending" });
      saved.sort((a, b) => a.event_id.localeCompare(b.event_id));
      expect(await rows()).toEqual(saved);
    }
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
