import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

const origin = "http://127.0.0.1:4330";

async function request(path, options = {}) {
  const response = await fetch("http://127.0.0.1:4310" + path, {
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    ...options,
    headers: { Origin: origin, ...options.headers },
  });
  assert.equal(response.headers.get("cache-control"), "no-store");
  for (const name of response.headers.keys()) {
    assert.ok(!name.startsWith("access-control-"));
  }
  return response;
}

async function waitForLive() {
  const signal = AbortSignal.timeout(10000);
  for (;;) {
    try {
      const response = await request("/live", { signal });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { live: true });
      return;
    } catch (error) {
      if (error.cause?.code !== "ECONNREFUSED") throw error;
      await delay(100, undefined, { signal });
    }
  }
}

async function checkBlocked(path, payload) {
  const response = await request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  assert.equal(response.status, 403);
  await response.body?.cancel();
}

function checkListeners() {
  // Conferir também listeners em endereços curinga ou IPv6 no namespace da imagem.
  const ports = new Set();
  for (const file of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    let table;
    try {
      table = readFileSync(file, "utf8");
    } catch (error) {
      if (file === "/proc/net/tcp6" && error.code === "ENOENT") continue;
      throw error;
    }
    for (const row of table.trim().split("\n").slice(1)) {
      const [, local, , state] = row.trim().split(/\s+/);
      if (state !== "0A") continue;
      const [address, hex] = local.split(":");
      const port = Number.parseInt(hex, 16);
      if (port === 4310) assert.equal(address, "0100007F");
      ports.add(port);
    }
  }
  assert.ok(ports.has(4310));
  for (const port of [4330, 4331, 4340]) assert.ok(!ports.has(port));
}

try {
  const mode = process.argv[2];
  assert.ok(mode === "ready" || mode === "unavailable");
  await waitForLive();
  const ready = mode === "ready";
  const health = await request("/ready");
  assert.equal(health.status, ready ? 200 : 503);
  assert.deepEqual(await health.json(), { ready });

  const installationId = randomUUID();
  const observation = {
    schemaVersion: 1,
    installationId,
    source: "runtime",
    artifactVersion: "1.1.0",
    context: "http",
    origin,
  };
  await checkBlocked("/v1/observations", {
    ...observation,
    eventId: randomUUID(),
  });
  await checkBlocked("/v1/observations", {
    ...observation,
    eventId: randomUUID(),
    pagePath: "/vendas",
  });
  await checkBlocked("/v1/sessions/heartbeat", {
    installationId,
    sessionId: randomUUID(),
  });
  const invalid = await request("/v1/observations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{",
  });
  assert.equal(invalid.status, 403);
  await invalid.body?.cancel();
  const report = await request("/report");
  assert.equal(report.status, 404);
  await report.body?.cancel();
  assert.equal(
    lstatSync("/app/.local/admin.key", { throwIfNoEntry: false }),
    undefined,
  );
  checkListeners();
} catch {
  console.error("Falha na verificação do perfil de diagnóstico.");
  process.exitCode = 1;
}
