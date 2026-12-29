// Run through stdin inside the synthetic admin container. Never export its key.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { request } from "node:http";

const [
  admin,
  ingestion,
  project,
  installationId,
  origin,
  eventId,
  httpsProject,
] = process.argv.slice(2);
assert.match(admin, /^http:\/\/localhost:[1-9][0-9]{0,4}$/);
assert.match(ingestion, /^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/);
async function call(url, path, status, headers = {}, body) {
  const response = await new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: "127.0.0.1",
        port: new URL(url).port,
        path,
        method: body !== undefined ? "POST" : "GET",
        headers: { host: new URL(url).host, ...headers },
        signal: AbortSignal.timeout(5000),
      },
      resolve,
    );
    req.on("error", reject);
    req.end(body);
  });
  if (response.statusCode !== status) {
    console.error("HTTP", path.split("?")[0], response.statusCode, status);
    process.exit(1);
  }
  if (url === admin)
    assert.equal(response.headers["cache-control"], "no-store");
  let data = "";
  for await (const part of response) data += part;
  return { headers: response.headers, data };
}
for (const name of ["live", "ready"]) {
  assert.deepEqual(JSON.parse((await call(ingestion, "/" + name, 200)).data), {
    [name]: true,
  });
  const probe = await call(admin, "/" + name, 200);
  assert.deepEqual(JSON.parse(probe.data), { ok: true });
  assert.ok(!probe.headers["set-cookie"]);
}
await call(admin, "/projects", 401);
await call(ingestion, "/projects", 404);
const session = await call(
  admin,
  "/session",
  204,
  { origin: admin, "content-type": "application/json" },
  JSON.stringify({ key: readFileSync(".local/private-admin.key", "utf8") }),
);
const cookie = session.headers["set-cookie"][0].split(";")[0];
const projects = JSON.parse(
  (await call(admin, "/projects", 200, { cookie })).data,
);
assert.equal(projects.length, 2);
assert.deepEqual(
  projects.map((item) => item.id).sort(),
  [project, httpsProject].sort(),
);
const alerts = JSON.parse(
  (await call(admin, "/notifications?project=" + project, 200, { cookie }))
    .data,
);
assert.equal(alerts.totals.accepted, 2);
const { csrf } = JSON.parse(
  (await call(admin, "/report", 200, { cookie })).data,
);
await call(admin, "/logout", 403, { cookie, origin: admin }, "");
await call(admin, "/projects", 200, { cookie });
await call(
  admin,
  "/logout",
  204,
  {
    cookie,
    origin: admin,
    "x-csrf-token": csrf,
  },
  "",
);
await call(admin, "/projects", 401, { cookie });
const body = JSON.stringify({
  schemaVersion: 1,
  eventId,
  installationId,
  source: "runtime",
  artifactVersion: "1.1.0",
  context: "http",
  origin,
});
for (let i = 0; i < 2; i++)
  await call(
    ingestion,
    "/events",
    202,
    { origin, "content-type": "application/json" },
    body,
  );
console.log("OK");
