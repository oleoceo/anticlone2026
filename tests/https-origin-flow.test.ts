import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { request as requestHttp, type IncomingHttpHeaders } from "node:http";
import { request as requestTls } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { closeResources } from "./close-resources.js";
import { createProject } from "../apps/admin/projects.js";
import {
  createInstallation,
  verifyInstallation,
} from "../apps/admin/installations.js";
import { processOne } from "../apps/worker/index.js";

const hosts = ["first.example.test", "second.example.test"];
const entry = "dist/apps/public/ingestion.js";

async function certificate(dir: string, names: string[]) {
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
      "subjectAltName=" + names.map((host) => "DNS:" + host).join(","),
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

function client(
  port: number,
  ca: Buffer,
  servername: string,
  defaultOrigin: string,
  mode: "lab" | "proxy" | "tls",
) {
  const request = mode === "proxy" ? requestHttp : requestTls;
  return function probe(
    path: string,
    {
      method = "GET",
      host = servername,
      origin = defaultOrigin,
      body = "",
    } = {},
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
            host: mode === "lab" ? host + ":" + port : host,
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

async function checkOriginFlow(mode: "lab" | "proxy" | "tls") {
  const homologation = mode !== "lab";
  const original = homologation
    ? "https://original.pages.test"
    : "http://127.0.0.1:21054";
  const copy = homologation
    ? "https://copy.pages.test"
    : "http://127.0.0.1:21055";
  const context = homologation ? "https" : "http";
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  let project: string = randomUUID();
  let installation: string = randomUUID();
  try {
    const dir = await mkdtemp(join(tmpdir(), "https-origin-"));
    cleanup.unshift(() => rm(dir, { recursive: true, force: true }));
    // Ensure overlap is refused even when the TLS certificate covers both page names.
    const ca = await certificate(
      dir,
      mode === "tls"
        ? [...hosts, new URL(original).hostname, new URL(copy).hostname]
        : hosts,
    );
    if (homologation) {
      await expect(
        createProject(db, { name: "Escopo", originalOrigin: copy }, original),
      ).rejects.toThrow();
      project = (
        await createProject(
          db,
          { name: "Escopo", originalOrigin: original },
          original,
        )
      ).id;
    } else {
      await db.query("INSERT INTO projects(id,original_origin) VALUES($1,$2)", [
        project,
        original,
      ]);
    }
    cleanup.unshift(() =>
      db.query("DELETE FROM projects WHERE id=$1", [project]),
    );
    if (homologation) {
      const requestId = randomUUID();
      expect(await createInstallation(db, project, { requestId })).toBeNull();
      expect(
        await createInstallation(db, project, { requestId }, copy),
      ).toBeNull();
      const created = await createInstallation(
        db,
        project,
        { requestId },
        original,
      );
      expect(created).not.toBeNull();
      installation = created!.id;
      expect(
        await createInstallation(db, project, { requestId }, original),
      ).toEqual(created);
    } else {
      await db.query("INSERT INTO installations(id,project_id) VALUES($1,$2)", [
        installation,
        project,
      ]);
    }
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
      ...(mode === "proxy"
        ? { INGESTION_PROXY_PORT: "0" }
        : {
            INGESTION_TLS_PORT: "0",
            INGESTION_TLS_CERT: join(dir, "cert.pem"),
            INGESTION_TLS_KEY: join(dir, "key.pem"),
          }),
      HOMOLOGATION_ORIGINS: homologation ? original + "," + copy : undefined,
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
    if (mode === "proxy") {
      check({ ...env, INGESTION_TLS_PORT: "0" }, false);
      check({ ...env, INGESTION_PROXY_PORT: undefined }, false);
    } else {
      check({ ...env, INGESTION_TLS_KEY: undefined }, false);
      check(
        { ...env, INGESTION_TLS_HOSTS: hosts[0] + ",outside.example.test" },
        false,
      );
    }
    if (homologation) {
      for (const page of [original, copy]) {
        for (const index of [0, 1]) {
          const overlapping = [...hosts];
          overlapping[index] = new URL(page).hostname;
          check({ ...env, INGESTION_TLS_HOSTS: overlapping.join(",") }, false);
        }
      }
      check({ ...env, HOMOLOGATION_ORIGINS: undefined }, false);
      check({ ...env, HOMOLOGATION_ORIGINS: copy + "," + original }, false);
      check(
        { ...env, HOMOLOGATION_ORIGINS: original + "/path," + copy },
        false,
      );
      const worker = spawnSync(
        process.execPath,
        ["dist/apps/worker/start.js", "--check-config"],
        {
          env: {
            DATABASE_URL: env.DATABASE_URL,
            HOMOLOGATION_ORIGINS: env.HOMOLOGATION_ORIGINS,
            SERVICE_BINDING: env.SERVICE_BINDING,
            WORKER_INSTALLATION_ID: installation,
            WORKER_COPY_ORIGIN: copy,
            WORKER_SMTP_PORT: "21252",
          },
          encoding: "utf8",
          timeout: 5000,
          killSignal: "SIGKILL",
        },
      );
      expect(worker.status).toBe(0);
      expect(worker.stdout.trim()).toBe("OK");
    }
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
      const probe = client(Number(tls), ca, host, copy, mode);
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
      const other = mode === "proxy" ? "other.invalid.test" : hosts[1 - index];
      const foreign = homologation
        ? "https://unknown.pages.test"
        : "http://127.0.0.1:21056";
      expect((await probe(asset, { host: other })).status).toBe(403);
      expect((await probe(asset, { origin: foreign })).status).toBe(403);
      for (const part of ["bootstrap", "legacy"]) {
        const modulePath = "/assets/" + part + "/v1.2.0.js";
        const scoped = await probe(modulePath);
        expect(scoped.status).toBe(homologation ? 200 : 403);
        if (homologation) {
          expect(scoped.headers["cache-control"]).toBe("no-store");
          expect(scoped.headers["access-control-allow-origin"]).toBe(copy);
          expect(scoped.bytes.toString()).not.toContain(installation);
          expect(scoped.bytes.toString()).not.toContain(original);
          expect((await probe(modulePath, { origin: foreign })).status).toBe(
            403,
          );
          expect((await probe(modulePath + "?v=1")).status).toBe(403);
          expect((await probe(modulePath, { host: other })).status).toBe(403);
        }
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
          context,
          origin: copy,
          sessionId: randomUUID(),
        }),
      };
      for (const route of [
        "/v1/sessions/heartbeat",
        "/ordinary/prepare",
        "/ordinary/start",
      ]) {
        expect((await probe(route, post)).status).toBe(403);
      }
      if (homologation) {
        const body = JSON.stringify({
          ...JSON.parse(post.body),
          origin: foreign,
        });
        for (const route of ["/events", "/v1/observations"]) {
          expect(
            (await probe(route, { ...post, body, origin: foreign })).status,
          ).toBe(403);
          expect((await probe(route, { ...post, body })).status).toBe(403);
        }
      }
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
      const path = homologation && index === 1 ? "/v1/observations" : "/events";
      if (homologation) {
        const event = JSON.parse(post.body);
        const minimal = {
          ...event,
          artifactVersion: "1.2.0",
          sessionId: undefined,
        };
        for (const [route, invalid] of [
          ["/v1/observations", minimal],
          ["/events", { ...minimal, sessionId: randomUUID() }],
          ["/events", { ...minimal, observedAt: new Date().toISOString() }],
        ] as const) {
          expect(
            (await probe(route, { ...post, body: JSON.stringify(invalid) }))
              .status,
          ).toBe(403);
        }
        for (const invalid of [
          { ...event, installationId: randomUUID() },
          { ...event, context: "http" },
          { ...event, origin: original },
        ]) {
          const refused = await probe(path, {
            ...post,
            body: JSON.stringify(invalid),
          });
          expect([400, 403]).toContain(refused.status);
        }
      }
      const accepted = await probe(path, post);
      expect(accepted.status).toBe(202);
      expect(accepted.headers["access-control-allow-origin"]).toBe(copy);
      expect(JSON.parse(accepted.bytes.toString())).toEqual({
        accepted: true,
      });
      saved.push({ event_id: eventId, origin: copy, status: "pending" });
      saved.sort((a, b) => a.event_id.localeCompare(b.event_id));
      expect(await rows()).toEqual(saved);
    }
    if (homologation) {
      const scope = { project, installation, original, copy };
      expect(
        await verifyInstallation(db, project, installation, scope),
      ).toMatchObject([{ source: "runtime", total: 2, origin: copy }]);
      expect(
        await processOne(db, installation, copy, true, {
          ...scope,
          project: randomUUID(),
        }),
      ).toBe(false);
      for (let count = 0; count < hosts.length; count++)
        expect(await processOne(db, installation, copy, true, scope)).toBe(
          true,
        );
      expect((await rows()).map(({ status }) => status)).toEqual([
        "done",
        "done",
      ]);
      expect(
        (await db.query("SELECT FROM incidents WHERE project_id=$1", [project]))
          .rowCount,
      ).toBe(0);
    }
  } finally {
    await closeResources(cleanup);
  }
}

test.each(["lab", "proxy", "tls"] as const)(
  "T5 • distribuição e ingestão por dois hosts no modo %s",
  checkOriginFlow,
  30000,
);
