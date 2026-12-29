import { createInterface } from "node:readline";
import { checkHttpsRecovery } from "./check-https-recovery.mjs";
import { serviceLine } from "./service-line.mjs";
import { checkAdminPolicies } from "./check-admin-policies.mjs";
import { checkAdminAccount } from "./check-admin-account.mjs";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { deleteProject } from "../dist/apps/admin/delete-project.js";

const candidate = process.argv[2];
const baseline = process.argv[5];
let cwd = candidate;
const connectionString = process.env.DATABASE_URL;
if (
  !cwd ||
  !baseline ||
  baseline === candidate ||
  !/^postgresql:\/\/postgres:[0-9a-f]{40}@127\.0\.0\.1:[0-9]{1,5}\/services_check$/.test(
    connectionString,
  )
)
  throw Error("Banco local descartável obrigatório.");
const restoreUrl = process.env.RESTORE_SERVICES_URL;
delete process.env.RESTORE_SERVICES_URL;
if (
  !/^postgresql:\/\/postgres:[0-9a-f]{40}@127\.0\.0\.1:[0-9]{1,5}\/services_restored$/.test(
    restoreUrl,
  ) ||
  new URL(restoreUrl).port === new URL(connectionString).port
)
  throw Error("Destino local independente obrigatório.");
const source = new Pool({ connectionString });
let db = source;
const cleanup = [
  async () => {
    if (!source.ending) await source.end();
  },
];
const accounts = new Map();
const services = {
  "admin/start": "t_admin",
  "public/ingestion": "t_ingest",
  "worker/start": "t_worker",
  "worker/receipts": "t_receipt",
};
async function prepareAccounts() {
  for (const [entry, user] of Object.entries(services)) {
    const password = randomBytes(24).toString("hex");
    await db.query(`CREATE ROLE ${user} LOGIN PASSWORD '${password}'`);
    const url = new URL(connectionString);
    url.username = user;
    url.password = password;
    accounts.set(entry, url.href);
  }
  await db.query(
    await readFile(new URL("./service-grants.sql", import.meta.url), "utf8"),
  );
  await checkAccounts("services_check");
}
async function checkAccounts(database) {
  for (const [entry, url] of accounts) {
    const client = new Pool({ connectionString: url });
    try {
      const {
        rows: [role],
      } = await client.query(
        "SELECT current_database() AS database,rolname,rolsuper,rolcreaterole,rolcreatedb FROM pg_roles WHERE rolname=current_user",
      );
      assert.deepEqual(role, {
        database,
        rolname: services[entry],
        rolsuper: false,
        rolcreaterole: false,
        rolcreatedb: false,
      });
      const forbidden = {
        "admin/start": [
          "SELECT token FROM notification_attempts LIMIT 0",
          "SELECT lookup_hash FROM active_session_links LIMIT 0",
          "UPDATE notification_attempts SET receipt_at=NULL WHERE false",
        ],
        "public/ingestion": [
          "SELECT token FROM notification_attempts LIMIT 0",
          "SELECT ticket_cents FROM projects LIMIT 0",
          "UPDATE jobs SET status='done' WHERE false",
        ],
        "worker/start": [
          "SELECT session_hash FROM observations LIMIT 0",
          "UPDATE notification_attempts SET receipt_at=NULL WHERE false",
        ],
        "worker/receipts": [
          "SELECT name FROM projects LIMIT 0",
          "SELECT payload FROM observations LIMIT 0",
          "SELECT token FROM notification_attempts LIMIT 0",
          "UPDATE notification_attempts SET receipt_at=NULL WHERE false",
          "UPDATE outbox SET sent_at=NULL WHERE false",
          "SELECT session_hash FROM observations LIMIT 0",
        ],
      };
      for (const sql of forbidden[entry])
        await assert.rejects(client.query(sql), { code: "42501" });
    } finally {
      await client.end();
    }
  }
}
async function start(entry, env) {
  const account = accounts.get(entry);
  assert.ok(account);
  const child = spawn(process.execPath, ["dist/apps/" + entry + ".js"], {
    cwd,
    env: { ...env, DATABASE_URL: account },
    timeout: 60000,
    killSignal: "SIGKILL",
  });
  const exit = once(child, "exit");
  async function stop() {
    if (!child.killed) child.kill("SIGTERM");
    assert.equal((await exit)[0], 0, entry);
  }
  cleanup.unshift(stop);
  const lines = createInterface({ input: child.stdout });
  const output = lines[Symbol.asyncIterator]();
  const deadline = setTimeout(() => child.kill("SIGKILL"), 12000);
  async function nextLine() {
    const { value, done } = await output.next();
    if (done || !value) throw Error(entry + " indisponível");
    return value.trim();
  }
  try {
    const line = await nextLine();
    const second =
      env.INGESTION_PROXY_PORT !== undefined ? await nextLine() : undefined;
    return { line, second, stop };
  } finally {
    clearTimeout(deadline);
    lines.close();
    child.stdout.resume();
  }
}
async function site() {
  const server = createServer(async (req, res) => {
    const name = new Map([
      ["/bootstrap.js", "bootstrap"],
      ["/legacy.js", "legacy"],
    ]).get(req.url);
    let script;
    if (name) {
      try {
        script = await readFile(join(cwd, "dist/browser", name, "v1.1.0.js"));
      } catch {
        res.writeHead(500).end();
        return;
      }
    }
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", script ? "text/javascript" : "text/html");
    res.end(script ?? "<title>Teste T6</title>");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  cleanup.unshift(() => new Promise((resolve) => server.close(resolve)));
  return "http://127.0.0.1:" + server.address().port;
}
async function count(sql) {
  return (await db.query("SELECT FROM " + sql)).rowCount;
}
async function processed(n, deliveries = 1) {
  for (let i = 0; i < 100; i++) {
    if (
      (await count("jobs WHERE status='done'")) === n &&
      (n === 2 ||
        (await count("outbox WHERE sent_at IS NOT NULL")) === deliveries)
    )
      return;
    await wait(100);
  }
  throw Error("Fila incompleta para " + n + " eventos");
}
try {
  await prepareAccounts();
  const keyPath = join(candidate, ".local/private-admin.key");
  const adminProbe = spawnSync(
    process.execPath,
    ["dist/apps/admin/start.js", "--check-config"],
    {
      cwd: candidate,
      env: { DATABASE_URL: accounts.get("admin/start") },
      timeout: 5000,
      killSignal: "SIGKILL",
      encoding: "utf8",
    },
  );
  assert.equal(adminProbe.status, 0);
  assert.equal(adminProbe.stdout.trim(), "OK");
  await assert.rejects(readFile(keyPath), { code: "ENOENT" });
  const original = await site(),
    copy = await site();

  const browser = await chromium.launch();
  cleanup.unshift(() => browser.close());
  await checkAdminAccount({
    cwd: candidate,
    connectionString: accounts.get("admin/start"),
    browser,
  });
  async function login(config = {}) {
    const { line: url, stop } = await start("admin/start", {
      ...config,
      ADMIN_PORT: "0",
    });
    const page = await browser.newPage({
      viewport: { width: 360, height: 740 },
    });
    page.setDefaultTimeout(7000);
    assert.equal((await page.request.get(url + "/projects")).status(), 401);
    if (cwd === candidate) {
      async function probe(path, status) {
        const response = await page.request.get(url + path);
        assert.equal(response.status(), status);
        assert.equal(response.headers()["cache-control"], "no-store");
        assert.equal(response.headers()["set-cookie"], undefined);
        assert.deepEqual(await response.json(), { ok: status === 200 });
      }
      await probe("/live", 200);
      await probe("/ready", 200);
      if (db === source) {
        for (const privilege of [
          "SELECT ON installation_https",
          "UPDATE ON projects",
          "INSERT ON policy_history",
          "INSERT ON pages",
          "UPDATE ON pages",
          "INSERT ON page_pause_history",
          "INSERT ON page_ctas",
          "INSERT ON cta_history",
        ]) {
          await db.query(`REVOKE ${privilege} FROM t_admin`);
          try {
            await probe("/ready", 503);
            await probe("/live", 200);
          } finally {
            await db.query(`GRANT ${privilege} TO t_admin`);
          }
          await probe("/ready", 200);
        }
      }
      assert.equal((await page.request.get(url + "/projects")).status(), 401);
    }
    await page.goto(url);
    await page
      .getByLabel("Chave local")
      .fill(
        (await readFile(join(cwd, ".local/private-admin.key"), "utf8")).trim(),
      );
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.getByRole("heading", { name: "Dashboard" }).waitFor();
    const get = async (path) => {
      const response = await page.request.get(url + path);
      assert.equal(response.status(), 200);
      return response.json();
    };
    return { page, url, get, stop };
  }
  const { page, url, get, stop: stopAdmin } = await login();
  assert.deepEqual(await get("/projects"), []);
  async function save(path, button) {
    const [r] = await Promise.all([
      page.waitForResponse(
        (r) => r.url() === url + path && r.request().method() === "POST",
      ),
      button.click(),
    ]);
    assert.equal(r.status(), 201);
    const { id } = await r.json();
    assert.ok(id);
    return id;
  }
  await page
    .getByRole("button", { name: /Novo projeto/ })
    .first()
    .click();
  await page.locator('[name="name"]').fill("Conjunto T6");
  await page.locator('[name="originalOrigin"]').fill(original);
  const project = await save(
    "/projects",
    page.getByRole("button", { name: "Cadastrar projeto" }),
  );
  await page
    .getByRole("tab", { name: "Instalação", exact: true })
    .press("Enter");
  await page.getByText("Nova instalação").click();
  await page.getByLabel("Nome da instalação").fill("Oferta");
  const installation = await save(
    "/projects/" + project + "/installations",
    page.getByText("Criar instalação"),
  );
  await db.query(
    "INSERT INTO receipt_service.scope(installation,origin) VALUES($1,$2)",
    [installation, copy],
  );
  const savedPolicies = await checkAdminPolicies({ page, url, get, project });
  const binding = { project, installation, original, copy };
  const ingestion = {
    SERVICE_BINDING: JSON.stringify(binding),
    INGESTION_INSTALLATION_ID: installation,
    INGESTION_COPY_ORIGIN: copy,
    INGESTION_PORT: "0",
  };
  const worker = {
    SERVICE_BINDING: JSON.stringify(binding),
    WORKER_INSTALLATION_ID: installation,
    WORKER_COPY_ORIGIN: copy,
    WORKER_SMTP_PORT: "0",
  };
  const collector = { ...worker, RECEIPT_MODE: "scoped" };
  function refuse(entry, env) {
    const result = spawnSync(process.execPath, ["dist/apps/" + entry + ".js"], {
      cwd,
      env: { ...env, DATABASE_URL: accounts.get(entry) },
      timeout: 5000,
      killSignal: "SIGKILL",
    });
    assert.equal(result.status, 1, entry);
    assert.equal(result.stdout.length, 0);
  }
  refuse("worker/receipts", {
    ...collector,
    WORKER_COPY_ORIGIN: "http://127.0.0.1:1234",
  });
  await db.query(
    "REVOKE EXECUTE ON FUNCTION receipt_service.confirm(uuid,text,uuid) FROM t_receipt",
  );
  refuse("worker/receipts", collector);
  await db.query(
    "GRANT EXECUTE ON FUNCTION receipt_service.confirm(uuid,text,uuid) TO t_receipt",
  );
  await source.query("REVOKE INSERT(event_id) ON jobs FROM t_ingest");
  try {
    refuse("public/ingestion", ingestion);
  } finally {
    await source.query("GRANT INSERT(event_id) ON jobs TO t_ingest");
  }
  await db.query(
    "REVOKE UPDATE(receipt_at) ON notification_attempts FROM t_recorder",
  );
  refuse("worker/receipts", collector);
  await db.query(
    "GRANT UPDATE(receipt_at) ON notification_attempts TO t_recorder",
  );
  await db.query("REVOKE SELECT(payload) ON observations FROM t_recorder");
  refuse("worker/receipts", collector);
  await db.query("GRANT SELECT(payload) ON observations TO t_recorder");
  const { line: base, stop: stopIngestion } = await start(
    "public/ingestion",
    ingestion,
  );
  let endpoint = base + "/events";
  assert.equal((await fetch(base + "/report")).status, 404);
  // Exercise the same running candidate on the source before any restore.
  async function probeIngestion(path, status, body, privilege) {
    const response = await fetch(base + path, {
      redirect: "error",
      signal: AbortSignal.timeout(7000),
    });
    assert.equal(response.status, status, `${path} — ${privilege}`);
    assert.deepEqual(await response.json(), body);
  }
  for (const privilege of [
    "INSERT(event_id) ON public.jobs",
    "UPDATE(expires_at) ON public.active_session_links",
    "DELETE ON public.execution_attempts",
  ]) {
    await probeIngestion("/live", 200, { live: true }, privilege);
    await probeIngestion("/ready", 200, { ready: true }, privilege);
    await source.query(`REVOKE ${privilege} FROM t_ingest`);
    try {
      await probeIngestion("/ready", 503, { ready: false }, privilege);
      await probeIngestion("/live", 200, { live: true }, privilege);
    } finally {
      await source.query(`GRANT ${privilege} TO t_ingest`);
    }
    await probeIngestion("/ready", 200, { ready: true }, privilege);
  }
  const smtp = await start("worker/receipts", collector);
  worker.WORKER_SMTP_PORT = smtp.line;
  for (const [entry, config] of [
    ["public/ingestion", ingestion],
    ["worker/start", worker],
  ]) {
    const { SERVICE_BINDING, ...withoutBinding } = config;
    refuse(entry, withoutBinding);
    for (const changed of [
      { project: randomUUID() },
      { copy: original },
      { original: "http://127.0.0.1:1" },
    ])
      refuse(entry, {
        ...config,
        SERVICE_BINDING: JSON.stringify({
          ...JSON.parse(SERVICE_BINDING),
          ...changed,
        }),
      });
  }

  // Use the configured source before the first visit or worker startup.
  async function assertEmptyQueue(stage) {
    assert.equal(await count("jobs"), 0, stage);
    assert.equal(await count("outbox"), 0, stage);
    assert.equal(await count("notification_attempts"), 0, stage);
  }
  await assertEmptyQueue("before --check-config");
  for (const [entry, env, argument, expected = 0] of [
    ["admin/start", { ADMIN_PORT: "0" }, "--check-config"],
    ["public/ingestion", ingestion, "--check-config"],
    ["worker/receipts", collector, "--check-config"],
    ["worker/start", worker, "--check-config"],
    ["worker/start", worker, "--unknown", 1],
    [
      "public/ingestion",
      { ...ingestion, INGESTION_COPY_ORIGIN: original },
      "--check-config",
      1,
    ],
    ["admin/start", { ADMIN_USERNAME: "synthetic" }, "--check-config", 1],
  ]) {
    const account = accounts.get(entry);
    assert.ok(account);
    const stage = entry + " " + argument;
    const result = spawnSync(
      process.execPath,
      ["dist/apps/" + entry + ".js", argument],
      {
        cwd: candidate,
        env: { ...env, DATABASE_URL: account },
        timeout: 5000,
        killSignal: "SIGKILL",
        encoding: "utf8",
      },
    );
    assert.ifError(result.error);
    if (expected === 0) {
      assert.equal(result.status, 0, stage);
      assert.ok(result.stdout.trim() === "OK", stage + " stdout");
      assert.equal(result.stderr.length, 0, stage + " stderr");
    } else {
      assert.equal(result.status, 1, stage);
      assert.equal(result.stdout.length, 0, stage + " stdout");
    }
    await assertEmptyQueue(stage);
  }

  await db.query("REVOKE UPDATE(status) ON jobs FROM t_worker");
  refuse("worker/start", worker);
  await db.query("GRANT UPDATE(status) ON jobs TO t_worker");
  await db.query("REVOKE INSERT(hostname) ON incidents FROM t_worker");
  refuse("worker/start", worker);
  await db.query("GRANT INSERT(hostname) ON incidents TO t_worker");
  const first = await start("worker/start", worker);
  const visit = await browser.newPage();
  visit.setDefaultTimeout(7000);
  async function observe(origin) {
    await visit.goto(origin);
    const files = ["bootstrap", "legacy"].map(async (name) => {
      const response = await visit.waitForResponse(
        (r) =>
          r.url() === origin + "/" + name + ".js" &&
          r.request().method() === "GET",
      );
      assert.equal(response.status(), 200);
      assert.equal(response.headers()["cache-control"], "no-store");
      const expected = await readFile(
        join(cwd, "dist/browser", name, "v1.1.0.js"),
      );
      assert.ok(expected.equals(await response.body()));
    });
    const accepted = ["runtime", "legacy"].map((source) =>
      visit.waitForResponse(
        (r) =>
          r.url() === endpoint &&
          r.request().method() === "POST" &&
          r.request().postDataJSON().source === source,
      ),
    );
    const args = JSON.stringify([installation, endpoint, [original, copy]]);
    const [responses] = await Promise.all([
      Promise.all(accepted),
      Promise.all(files),
      visit.addScriptTag({
        type: "module",
        content: `import {bootstrap} from "/bootstrap.js"; import {legacy} from "/legacy.js";bootstrap(...${args});legacy(...${args});`,
      }),
    ]);
    for (const response of responses) assert.equal(response.status(), 202);
  }
  await observe(original);
  await processed(2);
  assert.equal(await count("incidents"), 0);
  await observe(copy);
  await processed(4);
  const receipt = async () =>
    (
      await db.query(
        "SELECT token, receipt_at::text FROM notification_attempts WHERE state='accepted' AND receipt_at IS NOT NULL",
      )
    ).rows;
  const before = await receipt();
  assert.equal(before.length, 1);
  await first.stop();
  const second = await start("worker/start", worker);
  await observe(copy);
  await processed(6);
  assert.equal(await count("incidents"), 1);
  assert.equal(await count("incident_evidence"), 4);
  assert.equal(await count("outbox"), 1);
  assert.equal(await count("notification_attempts"), 1);
  const after = await receipt();
  assert.equal(after.length, 1);
  assert.ok(
    before[0].token === after[0].token &&
      before[0].receipt_at === after[0].receipt_at,
  );
  const evidence = await db.query(
    `SELECT source,count(*)::int AS events FROM incident_evidence JOIN observations USING(installation_id,source,event_id)
  WHERE installation_id=$1 AND payload->>'origin'=$2 GROUP BY source ORDER BY source`,
    [installation, copy],
  );
  assert.deepEqual(evidence.rows, [
    { source: "legacy", events: 2 },
    { source: "runtime", events: 2 },
  ]);
  const [card] = await get("/projects");
  assert.equal(card.activeIncidents, 1);
  assert.equal(card.sessionMetrics.sessions, 1);
  const report = await get("/notifications?project=" + project);
  assert.equal(report.totals.accepted, 1);
  assert.equal(report.items[0].delivery, "Entregue localmente");
  await page.close();
  await stopAdmin();
  await stopIngestion();
  await second.stop();
  await smtp.stop();
  // Only the disposable fixture owner removes this archived synthetic project.
  const removed = "a1350000-0000-4000-8000-000000000001";
  const generation = async () =>
    (await db.query("SELECT generation FROM recovery_generation")).rows[0]
      .generation;
  await db.query(
    await readFile(new URL("./restore-project.sql", import.meta.url), "utf8"),
  );
  const httpsScope = {
    project: randomUUID(),
    installation: randomUUID(),
    original: "https://original.restore.test",
    copy: "https://copy.restore.test",
  };
  await db.query(
    "INSERT INTO projects(id,name,original_origin) VALUES($1,'HTTPS T6',$2)",
    [httpsScope.project, httpsScope.original],
  );
  await db.query("INSERT INTO installations(id,project_id) VALUES($1,$2)", [
    httpsScope.installation,
    httpsScope.project,
  ]);
  const previous = await generation();
  assert.equal(
    await deleteProject(
      db,
      removed,
      { confirmId: removed, revision: "a1350000-0000-4000-8000-000000000002" },
      "53000000-0000-4000-8000-000000000153",
    ),
    true,
  );
  const current = await generation();
  assert.notEqual(current, previous);
  async function switchFixtureScope(pool, from, to) {
    const result = await pool.query(
      "UPDATE receipt_service.scope SET installation=$1,origin=$2 WHERE installation=$3 AND origin=$4",
      [to.installation, to.copy, from.installation, from.copy],
    );
    assert.equal(result.rowCount, 1);
  }
  async function checkSavedScope(pool) {
    const { rows } = await pool.query(
      "SELECT installation,origin FROM receipt_service.scope",
    );
    assert.deepEqual(rows, [
      { installation: httpsScope.installation, origin: httpsScope.copy },
    ]);
  }
  await switchFixtureScope(source, binding, httpsScope);
  await checkSavedScope(source);
  execFileSync(
    "bash",
    [
      "scripts/restore-services.sh",
      process.argv[3],
      process.argv[4],
      process.argv[6],
    ],
    {
      stdio: "inherit",
      env: Object.fromEntries(
        Object.entries(process.env).filter(
          ([key]) => !["DATABASE_URL", "POSTGRES_PASSWORD"].includes(key),
        ),
      ),
    },
  );
  const restored = new Pool({ connectionString: restoreUrl });
  cleanup.unshift(() => restored.end());
  const identity = async (pool) =>
    (await pool.query("SELECT system_identifier FROM pg_control_system()"))
      .rows[0].system_identifier;
  assert.notEqual(await identity(source), await identity(restored));
  for (const [entry, user] of [
    ...Object.entries(services),
    ["outside", "t_outside"],
  ]) {
    const password = randomBytes(24).toString("hex");
    await restored.query(`ALTER ROLE ${user} PASSWORD '${password}'`);
    const url = new URL(restoreUrl);
    url.username = user;
    url.password =
      entry === "outside" ? password : new URL(accounts.get(entry)).password;
    const refused = new Pool({ connectionString: url.href });
    try {
      await assert.rejects(refused.query("SELECT 1"), {
        code: entry === "outside" ? "42501" : "28P01",
      });
    } finally {
      await refused.end();
    }
    if (entry !== "outside") {
      url.password = password;
      accounts.set(entry, url.href);
    }
  }
  await checkAccounts("services_restored");
  const target = process.argv[6];
  const image = process.argv[7];
  assert.match(target, /^[a-f0-9]{64}$/);
  assert.match(image, /^sha256:[a-f0-9]{64}$/);
  const label = execFileSync(
    "docker",
    [
      "inspect",
      "--type=container",
      "-f",
      '{{index .Config.Labels "anticlone.t6"}}',
      target,
    ],
    { encoding: "utf8" },
  );
  assert.equal(label.trim(), "synthetic");
  function imageCommand(entry, config, options) {
    const local = new URL(accounts.get(entry));
    local.port = "5432";
    const env = { ...config, DATABASE_URL: local.href };
    return {
      args: [
        "run",
        ...options,
        "--network",
        "container:" + target,
        "--read-only",
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges",
        "--pids-limit=128",
        "--cpus=1",
        "--memory=512m",
        ...Object.keys(env).flatMap((key) => ["-e", key]),
        image,
        "dist/apps/" + entry + ".js",
      ],
      env: { ...process.env, ...env },
    };
  }
  async function startImage(entry, config) {
    const name = "anticlone-t6-" + randomBytes(12).toString("hex");
    const options = ["--name", name, "--rm"];
    if (entry === "admin/start")
      options.push(
        "--tmpfs",
        "/app/.local:rw,noexec,nosuid,nodev,size=1m,uid=10001,gid=10001,mode=0700",
      );
    const { args, env } = imageCommand(entry, config, options);
    const child = spawn("docker", args, {
      env,
      timeout: 60000,
      killSignal: "SIGKILL",
    });
    const exit = once(child, "exit");
    let stopped = false;
    async function stop() {
      if (stopped) return;
      stopped = true;
      try {
        if (child.exitCode === null)
          execFileSync("docker", ["stop", "-t", "8", name], {
            stdio: "ignore",
            timeout: 12000,
          });
        assert.equal((await exit)[0], 0, entry);
      } finally {
        if (child.exitCode !== 0)
          spawnSync("docker", ["rm", "-f", name], {
            stdio: "ignore",
            timeout: 10000,
          });
      }
    }
    cleanup.unshift(stop);
    const line = await serviceLine(child.stdout);
    if (entry === "worker/receipts")
      assert.ok(/^[1-9][0-9]{0,4}$/.test(line) && Number(line) <= 65535);
    else if (entry === "worker/start") assert.ok(line === "Fila local pronta.");
    else
      assert.ok(
        /^http:\/\/(localhost|127\.0\.0\.1):[1-9][0-9]{0,4}$/.test(line),
      );
    // Inspect only non-secret fields. Never dump the container environment.
    const limits = execFileSync(
      "docker",
      [
        "inspect",
        "--type=container",
        "--format",
        "{{.Image}} {{.HostConfig.NetworkMode}} {{.HostConfig.NanoCpus}} {{.HostConfig.Memory}} {{.HostConfig.PidsLimit}}",
        name,
      ],
      { encoding: "utf8" },
    );
    assert.equal(
      limits.trim(),
      [image, "container:" + target, 1e9, 512 * 1024 ** 2, 128].join(" "),
    );
    return { line, stop, name };
  }
  db = restored;
  const incident = (
    await restored.query("SELECT id FROM incidents WHERE project_id=$1", [
      project,
    ])
  ).rows[0].id;
  const controlUrl = new URL(connectionString);
  controlUrl.pathname = "/postgres";
  const control = new Pool({
    connectionString: controlUrl.href,
    connectionTimeoutMillis: 3000,
  });
  cleanup.unshift(() => control.end());
  assert.equal(await identity(control), await identity(source));
  await source.end();
  async function originOffline() {
    const state =
      await control.query(`SELECT datallowconn, pg_stat_get_db_numbackends(oid) AS sessions
      FROM pg_database WHERE datname='services_check'`);
    assert.deepEqual(state.rows, [{ datallowconn: false, sessions: 0 }]);
    const probe = new Pool({ connectionString, connectionTimeoutMillis: 3000 });
    try {
      await assert.rejects(probe.query("SELECT 1"), { code: "55000" });
    } finally {
      await probe.end();
    }
  }
  try {
    await control.query(
      "ALTER DATABASE services_check ALLOW_CONNECTIONS false",
    );
    await originOffline();
    await checkSavedScope(restored);
    refuse("worker/receipts", collector);
    const env = {
      HOMOLOGATION_ORIGINS: [httpsScope.original, httpsScope.copy].join(","),
      SERVICE_BINDING: JSON.stringify(httpsScope),
    };
    const scoped = {
      ...env,
      WORKER_INSTALLATION_ID: httpsScope.installation,
      WORKER_COPY_ORIGIN: httpsScope.copy,
      WORKER_SMTP_PORT: "0",
      RECEIPT_MODE: "scoped",
    };
    refuse("worker/receipts", { ...scoped, RECEIPT_MODE: "local" });
    const wrong = JSON.stringify({ ...httpsScope, project });
    refuse("worker/receipts", { ...scoped, SERVICE_BINDING: wrong });
    refuse("worker/receipts", { ...scoped, SERVICE_BINDING: undefined });
    refuse("admin/start", { ...env, ADMIN_PORT: "0", SERVICE_BINDING: wrong });
    const httpsPanel = await login(env);
    const report = await httpsPanel.get("/report");
    assert.deepEqual(report.homologationBinding, httpsScope);
    assert.equal(report.labInstallation, undefined);
    await httpsPanel.page.close();
    await httpsPanel.stop();
    await originOffline();
    await checkHttpsRecovery({ db: restored, scope: httpsScope, start });
    await originOffline();
    assert.equal(await generation(), current);
    assert.equal(
      (await restored.query("SELECT FROM projects WHERE id=$1", [removed]))
        .rowCount,
      0,
    );
    console.log(
      "T6 perfil HTTPS restaurado com origem indisponível e duas fontes consumidas.",
    );
    await checkSavedScope(restored);
    await switchFixtureScope(restored, httpsScope, binding);
    refuse("worker/receipts", scoped);
    for (const [entry, config] of [
      ["admin/start", { ADMIN_PORT: "0" }],
      ["public/ingestion", ingestion],
      ["worker/receipts", collector],
      ["worker/start", worker],
    ]) {
      const { args, env } = imageCommand(entry, config, ["--rm"]);
      const result = spawnSync("docker", [...args, "--check-config"], {
        env,
        encoding: "utf8",
        timeout: 15000,
      });
      assert.equal(result.status, 0, entry + " na imagem");
      assert.ok(
        result.stdout.trim() === "OK" && result.stderr.length === 0,
        entry + " saída da imagem",
      );
    }
    console.log(
      "T6 configuração dos quatro serviços na imagem aprovada com PG17 restaurado.",
    );
    for (const [release, total] of [
      [candidate, 8],
      [baseline, 10],
      [candidate, 12],
    ]) {
      cwd = release;
      assert.equal(await generation(), current);
      const panel = await login();
      await checkAdminPolicies({ ...panel, project, expected: savedPolicies });
      const api = await start("public/ingestion", ingestion);
      endpoint = api.line + "/events";
      const launchWorker = total === 12 ? startImage : start;
      const receipts = await launchWorker("worker/receipts", collector);
      worker.WORKER_SMTP_PORT = receipts.line;
      const consumer = await launchWorker("worker/start", worker);
      await observe(copy);
      await processed(total + 2);
      assert.equal(await count("incident_evidence"), total - 2);
      assert.equal(await count("notification_attempts"), 1);
      const kept = await receipt();
      assert.equal(kept.length, 1);
      assert.ok(
        kept[0].token === before[0].token &&
          kept[0].receipt_at === before[0].receipt_at,
      );
      const detail = await panel.get(
        "/projects/" + project + "/incidents/" + incident,
      );
      assert.equal(detail.evidence.length, total - 2);

      await panel.page
        .locator("#overview-status")
        .filter({ hasText: "Visão geral atualizada." })
        .waitFor();
      await panel.page
        .getByRole("navigation", { name: "Principal" })
        .getByRole("button", { name: "Meus projetos" })
        .click();
      const cardRestored = panel.page
        .locator("#project-" + project)
        .filter({ hasText: "Conjunto T6" });
      await cardRestored.waitFor();
      assert.deepEqual(
        await cardRestored.locator(".card-numbers strong").allTextContents(),
        ["1", "1"],
      );
      const cards = await panel.get("/projects");
      assert.equal(cards.length, 2);
      assert.equal(cards.find((c) => c.id === project)?.activeIncidents, 1);
      assert.equal(
        cards.find((c) => c.id === httpsScope.project)?.activeIncidents,
        0,
      );
      const notifications = await panel.get(
        "/notifications?project=" + project,
      );
      assert.equal(notifications.totals.accepted, 1);
      assert.equal(notifications.items.length, 1);
      assert.equal(notifications.items[0].delivery, "Entregue localmente");
      if (total === 12) {
        // A new incident must still be deliverable after the round trip.
        assert.equal(
          (
            await restored.query(
              "UPDATE incidents SET closed_at=clock_timestamp() WHERE id=$1 AND closed_at IS NULL",
              [incident],
            )
          ).rowCount,
          1,
        );
        await observe(copy);
        await processed(16, 2);
        await observe(copy);
        await processed(18, 2);
        assert.equal(await count("incidents"), 2);
        assert.equal(await count("notification_attempts"), 2);
        const delivered = await receipt();
        assert.equal(delivered.length, 2);
        assert.ok(
          delivered.some(
            (row) =>
              row.token === before[0].token &&
              row.receipt_at === before[0].receipt_at,
          ),
        );
        assert.ok(delivered.some((row) => row.token !== before[0].token));
        const updated = await panel.get("/notifications?project=" + project);
        assert.equal(updated.totals.accepted, 2);
      }
      await panel.page.close();
      await panel.stop();
      await api.stop();
      if (total === 12) {
        const adminImage = await startImage("admin/start", { ADMIN_PORT: "0" });
        const ingestionImage = await startImage("public/ingestion", ingestion);
        const eventId = randomUUID();
        const probe = spawnSync(
          "docker",
          [
            "exec",
            "-i",
            adminImage.name,
            "/bin/node",
            "--input-type=module",
            "-",
            adminImage.line,
            ingestionImage.line,
            project,
            installation,
            copy,
            eventId,
            httpsScope.project,
          ],
          {
            input: await readFile(
              new URL("./probe-services-image.mjs", import.meta.url),
            ),
            encoding: "utf8",
            timeout: 20000,
          },
        );
        const failure = probe.stderr?.match(
          /^HTTP \/[a-z]+ [0-9]{3} [0-9]{3}$/m,
        );
        assert.equal(probe.status, 0, failure?.[0] ?? "HTTP interno da imagem");
        assert.ok(probe.stdout.trim() === "OK" && probe.stderr.length === 0);
        await processed(19, 2);
        assert.equal(await count("jobs"), 19);
        assert.equal(await count("notification_attempts"), 2);
        assert.equal(
          (
            await restored.query(
              "SELECT FROM incident_evidence WHERE installation_id=$1 AND event_id=$2 AND source='runtime'",
              [installation, eventId],
            )
          ).rowCount,
          1,
        );
        await ingestionImage.stop();
        await adminImage.stop();
      }
      await consumer.stop();
      await receipts.stop();
      await originOffline();
      assert.equal(await generation(), current);
      assert.equal(
        (await restored.query("SELECT FROM projects WHERE id=$1", [removed]))
          .rowCount,
        0,
      );
    }
  } finally {
    await control.query("ALTER DATABASE services_check ALLOW_CONNECTIONS true");
  }
  const reopened = new Pool({
    connectionString,
    connectionTimeoutMillis: 3000,
  });
  cleanup.unshift(() => reopened.end());
  await checkSavedScope(reopened);
  assert.equal((await reopened.query("SELECT FROM jobs")).rowCount, 6);
  assert.equal(
    (await reopened.query("SELECT FROM incident_evidence")).rowCount,
    4,
  );
  assert.equal(
    (await reopened.query("SELECT FROM notification_attempts")).rowCount,
    1,
  );
  console.log(
    "T6 aprovado com origem indisponível, retorno à referência e retomada, ciclo HTTP e duas fontes HTTPS, dois recibos para duas ocorrências.",
  );
} finally {
  for (const close of cleanup)
    await close().catch(() => {
      process.exitCode = 1;
      console.error("Falha ao encerrar recurso T6.");
    });
}
