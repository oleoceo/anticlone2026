import assert from "node:assert/strict";
import { lstat } from "node:fs/promises";
import { get } from "node:http";

// O painel exige Host localhost. Fixar o destino IPv4 evita DNS e redirects.
async function check(port, path, status, mime) {
  const admin = port === 4340;
  const response = await new Promise((resolve, reject) => {
    get(
      {
        hostname: "127.0.0.1",
        port,
        path,
        headers: admin ? { Host: "localhost:4340" } : {},
        agent: false,
        signal: AbortSignal.timeout(5000),
      },
      resolve,
    ).once("error", reject);
  });
  try {
    assert.equal(response.statusCode, status);
    if (admin) assert.equal(response.headers["cache-control"], "no-store");
    if (!mime) return;
    assert.equal(response.headers["content-type"]?.split(";")[0], mime);
    response.setEncoding("utf8");
    let body = "";
    for await (const chunk of response) body += chunk;
    assert.ok(body.trim().length > 0);
    return body;
  } finally {
    response.destroy();
  }
}

try {
  const key = await lstat("/app/.local/admin.key");
  assert.ok(key.isFile());
  assert.equal(key.mode & 0o7777, 0o600);
  assert.equal(key.uid, 10001);

  const ready = await check(4310, "/ready", 200, "application/json");
  assert.equal(JSON.parse(ready).ready, true);
  for (const port of [4330, 4331]) {
    const diagnostic = await check(
      port,
      "/diagnostic",
      200,
      "application/json",
    );
    const { sources, incidents } = JSON.parse(diagnostic);
    assert.ok(Array.isArray(sources) && Array.isArray(incidents));
  }
  const html = await check(4340, "/", 200, "text/html");
  assert.ok(html.includes("/admin.js"));
  await check(4340, "/admin.js", 200, "text/javascript");
  await check(4340, "/report", 401);
  console.log(
    "T6: HTTP local, acesso privado e permissões da chave verificados.",
  );
} catch {
  console.error("T6: falha na verificação HTTP ou nas permissões da chave.");
  process.exitCode = 1;
}
