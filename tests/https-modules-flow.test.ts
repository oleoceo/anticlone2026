import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { request as plain } from "node:http";
import { request as secure } from "node:https";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { certificate } from "./https-certificate.js";
import { createInterface } from "node:readline";
import { chromium, type Request } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { processOne } from "../apps/worker/index.js";
import { closeResources } from "./close-resources.js";

const original = "https://original.pages.test";
const copy = "https://copy.pages.test";
const outside = "https://outside.pages.test";
const modules = [
  { name: "bootstrap", source: "runtime", host: "first.example.test" },
  { name: "legacy", source: "legacy", host: "second.example.test" },
] as const;

// Only the HTTPS edge is simulated. The browser supplies Origin and the actual
// private listener handles the canonical external Host, CORS, assets and events.
async function forward(port: number, req: Request, ca?: Buffer) {
  const request = ca ? secure : plain;
  const url = new URL(req.url());
  const headers: Record<string, string> = { host: url.host };
  for (const key of [
    "origin",
    "content-type",
    "access-control-request-method",
    "access-control-request-headers",
  ]) {
    const value = await req.headerValue(key);
    if (value !== null) headers[key] = value;
  }
  return new Promise<{
    status: number;
    headers: Record<string, string>;
    body: Buffer;
  }>((resolve, reject) => {
    const upstream = request(
      {
        hostname: "127.0.0.1",
        port,
        ...(ca
          ? { ca, servername: url.hostname, rejectUnauthorized: true }
          : {}),
        method: req.method(),
        path: url.pathname + url.search,
        headers,
        signal: AbortSignal.timeout(4000),
        agent: false,
      },
      (res) => {
        const body: Buffer[] = [];
        res.on("data", (chunk) => body.push(chunk));
        res.once("error", reject);
        res.once("end", () => {
          const headers: Record<string, string> = {};
          for (const [key, value] of Object.entries(res.headers)) {
            if (
              typeof value === "string" &&
              (key.startsWith("access-control-") ||
                key === "content-type" ||
                key === "cache-control")
            )
              headers[key] = value;
          }
          resolve({
            status: res.statusCode ?? 0,
            headers,
            body: Buffer.concat(body),
          });
        });
      },
    );
    upstream.once("error", reject);
    upstream.end(req.postDataBuffer());
  });
}

test.each(["http", "tls"])(
  "T4 • Nuvora via %s • ESM HTTPS em duas origens autorizadas, fontes independentes e eventos sem comprovação de publicação",
  checkLanding,
  30000,
);

async function checkLanding(mode: string) {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const project = randomUUID(),
    installation = randomUUID();
  const scope = { project, installation, original, copy };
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
    cleanup.unshift(() =>
      db.query("DELETE FROM observations WHERE installation_id=$1", [
        installation,
      ]),
    );
    const dir = await mkdtemp(join(tmpdir(), "nuvora-"));
    cleanup.unshift(() => rm(dir, { recursive: true, force: true }));
    const ca =
      mode === "tls"
        ? await certificate(
            dir,
            modules.map((m) => m.host),
          )
        : undefined;
    const child = spawn(process.execPath, ["dist/apps/public/ingestion.js"], {
      env: {
        DATABASE_URL: process.env.DATABASE_URL,
        SERVICE_BINDING: JSON.stringify(scope),
        INGESTION_INSTALLATION_ID: installation,
        INGESTION_COPY_ORIGIN: copy,
        HOMOLOGATION_ORIGINS: [original, copy].join(","),
        INGESTION_TLS_HOSTS: modules.map((m) => m.host).join(","),
        INGESTION_PORT: "0",
        ...(ca
          ? {
              INGESTION_TLS_PORT: "0",
              INGESTION_TLS_CERT: join(dir, "cert.pem"),
              INGESTION_TLS_KEY: join(dir, "key.pem"),
            }
          : { INGESTION_PROXY_PORT: "0" }),
      },
      stdio: ["ignore", "pipe", "ignore"],
    });
    const exit = once(child, "close");
    const lines = createInterface({ input: child.stdout });
    const startup = setTimeout(() => child.kill("SIGKILL"), 6000);
    cleanup.unshift(async () => {
      clearTimeout(startup);
      child.kill("SIGTERM");
      const deadline = setTimeout(() => child.kill("SIGKILL"), 4000);
      try {
        expect(await exit).toEqual([0, null]);
      } finally {
        clearTimeout(deadline);
        lines.close();
      }
    });
    const output = lines[Symbol.asyncIterator]();
    expect((await output.next()).value).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    const port = Number((await output.next()).value);
    expect(port).toBeGreaterThan(0);
    clearTimeout(startup);

    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const page = await browser.newPage({ serviceWorkers: "block" });
    page.setDefaultTimeout(5000);
    const unexpected: string[] = [];
    const posts: Array<{
      host: string;
      status: number;
      payload: Record<string, unknown>;
    }> = [];
    const assets: number[] = [];
    const originals = new Map<string, Buffer>();
    let offline: string | undefined;

    await page.route("**/*", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (
        [original, copy, outside].includes(url.origin) &&
        req.method() === "GET"
      ) {
        if (url.pathname === "/")
          return route.fulfill({
            contentType: "text/html",
            body: '<a href="/checkout">Oferta</a>',
          });
        if (url.pathname === "/checkout")
          return route.fulfill({
            contentType: "text/plain",
            body: "Oferta local",
          });
      }
      const script = modules.find((m) => url.origin === "https://" + m.host);
      const asset =
        script &&
        req.method() === "GET" &&
        url.pathname === "/assets/" + script.name + "/v1.2.0.js";
      if (
        !script ||
        url.search ||
        (!asset &&
          !(
            url.pathname === "/events" &&
            ["OPTIONS", "POST"].includes(req.method())
          ))
      ) {
        unexpected.push(req.method() + " " + url.href);
        return route.abort();
      }
      if (req.method() === "POST" && offline === url.host) {
        posts.push({
          host: url.host,
          status: 0,
          payload: req.postDataJSON(),
        });
        return route.abort();
      }
      const result = await forward(port, req, ca);
      if (asset) {
        assets.push(result.status);
        if ((await req.headerValue("origin")) === original)
          originals.set(url.href, result.body);
      }
      if (req.method() === "POST")
        posts.push({
          host: url.host,
          status: result.status,
          payload: req.postDataJSON(),
        });
      return route.fulfill(result);
    });

    for (const [origin, failed] of [
      [original, undefined],
      [copy, undefined],
      [copy, modules[0].host],
      [copy, modules[1].host],
      [outside, undefined],
    ] as const) {
      offline = failed;
      const address = origin + "/?private=fixture#ignored";
      await page.goto(address);
      for (const { host, source, name } of modules) {
        const file = "https://" + host + "/assets/" + name + "/v1.2.0.js";
        // Keep import() inside Chromium, outside the test runner's transform.
        const load = "import(" + JSON.stringify(file) + ")";
        const before = posts.length;
        if (origin === outside) {
          expect(await page.evaluate(load + ".then(()=>true,()=>false)")).toBe(
            false,
          );
          expect(assets.at(-1)).toBe(403);
          expect(posts).toHaveLength(before);
          continue;
        }
        const send = (id: string) =>
          page.evaluate(
            load + ".then(m=>m." + name + "(" + JSON.stringify(id) + "))",
          );
        expect(await send(randomUUID())).toBe(false);
        expect(posts).toHaveLength(before);
        if (origin === original) {
          const call = "m." + name + "(" + JSON.stringify(installation) + ")";
          const results = await page.evaluate<boolean[]>(
            `${load}.then(m=>Promise.all([${call},${call}]))`,
          );
          expect(results.sort()).toEqual([false, true]);
        } else expect(await send(installation)).toBe(host !== failed);
        expect(await send(installation)).toBe(false);
        expect(posts).toHaveLength(before + 1);
        expect(posts[before]).toEqual({
          host,
          status: host === failed ? 0 : 202,
          payload: {
            schemaVersion: 1,
            eventId: expect.any(String),
            installationId: installation,
            source,
            artifactVersion: "1.2.0",
            context: "https",
            origin,
          },
        });
      }
      expect(page.url()).toBe(address);
      expect(
        await page.evaluate(() => [localStorage.length, sessionStorage.length]),
      ).toEqual([0, 0]);
      await page.getByRole("link", { name: "Oferta" }).click();
      await page.waitForURL(origin + "/checkout");
      expect(await page.locator("body").innerText()).toBe("Oferta local");
    }
    // Preserve the exact module URL and bytes, allowing the import so that
    // only the module's own origin check prevents reuse on the other page.
    const beforeReplay = posts.length;
    await page.goto(copy + "/");
    for (const { host, name } of modules) {
      const file = "https://" + host + "/assets/" + name + "/v1.2.0.js";
      const body = originals.get(file);
      if (!body) throw Error("Módulo original ausente");
      await page.route(
        file,
        (route) =>
          route.fulfill({
            contentType: "text/javascript",
            headers: { "access-control-allow-origin": copy },
            body,
          }),
        { times: 1 },
      );
      expect(
        await page.evaluate(
          `import(${JSON.stringify(file)}).then(m=>m.${name}(${JSON.stringify(installation)}))`,
        ),
      ).toBe(false);
    }
    expect(posts).toHaveLength(beforeReplay);
    expect(unexpected).toEqual([]);
    expect(assets).toEqual([...Array(8).fill(200), 403, 403]);
    // Use the shipped landing and loader. Only substitute public configuration in memory.
    await page.setViewportSize({ width: 360, height: 820 });
    let configured = false;
    const config = {
      version: "1.2.0",
      installationId: installation,
      allowedOrigins: [original, copy],
      bootstrapOrigin: "https://" + modules[0].host,
      legacyOrigin: "https://" + modules[1].host,
    };
    const files = new Set([
      "/",
      "/checkout/",
      "/styles.css",
      "/protection-config.js",
      "/protection.js",
      "/assets/hero.webp",
      "/assets/ritual.webp",
    ]);
    await page.route("**/*", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (![original, copy, outside].includes(url.origin))
        return route.fallback();
      if (req.method() !== "GET" || url.search || !files.has(url.pathname)) {
        unexpected.push(url.href);
        return route.abort();
      }
      if (configured && url.pathname === "/protection-config.js")
        return route.fulfill({
          contentType: "text/javascript",
          body: "export default " + JSON.stringify(config),
        });
      return route.fulfill({
        path:
          "landingpage" +
          url.pathname +
          (url.pathname.endsWith("/") ? "index.html" : ""),
      });
    });
    for (const [origin, active, failed] of [
      [original, false, undefined],
      [outside, true, undefined],
      [original, true, undefined],
      [copy, true, undefined],
      [copy, true, modules[0].host],
      [copy, true, modules[1].host],
    ] as const) {
      configured = active;
      offline = failed;
      const start = posts.length,
        downloads = assets.length;
      await page.goto(origin + "/", { waitUntil: "networkidle" });
      const expected = active && origin !== outside ? modules : [];
      expect(assets.slice(downloads)).toEqual(expected.map(() => 200));
      expect(posts.slice(start)).toHaveLength(expected.length);
      for (const { host, source } of expected) {
        expect(posts.slice(start)).toContainEqual({
          host,
          status: failed === host ? 0 : 202,
          payload: expect.objectContaining({
            installationId: installation,
            origin,
            source,
            artifactVersion: "1.2.0",
          }),
        });
      }
      await page.locator('[data-cta="hero"]').click();
      await page.waitForURL(origin + "/checkout/");
      expect(await page.locator("h1").innerText()).toBe("Ritual de Brilho");
    }
    expect(unexpected).toEqual([]);
    const accepted = posts
      .filter((post) => post.status === 202)
      .map((post) => post.payload);
    expect(accepted).toHaveLength(12);
    expect(new Set(accepted.map((event) => event.eventId)).size).toBe(12);
    const saved = await db.query(
      `SELECT o.payload,o.session_hash,j.status FROM observations o LEFT JOIN jobs j USING(installation_id,source,event_id) WHERE o.installation_id=$1`,
      [installation],
    );
    expect(saved.rowCount).toBe(accepted.length);
    for (const payload of accepted) {
      expect(saved.rows).toContainEqual({
        payload,
        session_hash: null,
        status: "pending",
      });
      expect(await processOne(db, installation, copy, true, scope)).toBe(true);
    }
    expect(await processOne(db, installation, copy, true, scope)).toBe(false);
    expect(
      (await db.query("SELECT FROM incidents WHERE project_id=$1", [project]))
        .rowCount,
    ).toBe(0);
  } finally {
    await closeResources(cleanup);
  }
}
