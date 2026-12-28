// Run through stdin inside the synthetic admin container. Never export its key.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { request } from "node:http";

const [admin, ingestion, project] = process.argv.slice(2);
assert.match(admin, /^http:\/\/localhost:[1-9][0-9]{0,4}$/);
assert.match(ingestion, /^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/);
async function call(url, path, status, headers = {}, body) {
  const response = await new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: "127.0.0.1",
        port: new URL(url).port,
        path,
        method: body ? "POST" : "GET",
        headers: { host: new URL(url).host, ...headers },
        signal: AbortSignal.timeout(5000),
      },
      resolve,
    );
    req.on("error", reject);
    req.end(body);
  });
  assert.equal(response.statusCode, status);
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
assert.equal(projects.length, 1);
assert.ok(projects[0].id === project);
const alerts = JSON.parse(
  (await call(admin, "/notifications?project=" + project, 200, { cookie }))
    .data,
);
assert.equal(alerts.totals.accepted, 2);
const { csrf } = JSON.parse(
  (await call(admin, "/report", 200, { cookie })).data,
);
await call(admin, "/logout", 204, {
  cookie,
  origin: admin,
  "x-csrf-token": csrf,
});
await call(admin, "/projects", 401, { cookie });
console.log("OK");
