import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "@playwright/test";
import { Pool } from "pg";

const cwd = process.argv[2];
const connectionString = process.env.DATABASE_URL;
if (
  !cwd ||
  !/^postgresql:\/\/postgres:[0-9a-f]{40}@127\.0\.0\.1:[0-9]{1,5}\/services_check$/.test(
    connectionString,
  )
)
  throw Error("Banco local descartável obrigatório.");
const db = new Pool({ connectionString });
const cleanup = [() => db.end()];
const accounts = new Map();
async function prepareAccounts() {
  const services = {
    "admin/start": "t_admin",
    "public/ingestion": "t_ingest",
    "worker/start": "t_worker",
    "worker/receipts": "t_receipt",
  };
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
  for (const [entry, url] of accounts) {
    const client = new Pool({ connectionString: url });
    try {
      const {
        rows: [role],
      } = await client.query(
        "SELECT rolname,rolsuper,rolcreaterole,rolcreatedb FROM pg_roles WHERE rolname=current_user",
      );
      assert.deepEqual(role, {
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
    child.kill("SIGTERM");
    assert.equal((await exit)[0], 0, entry);
  }
  cleanup.unshift(stop);
  const [output] = await Promise.race([
    once(child.stdout, "data"),
    exit.then(() => {
      throw Error(entry + " indisponível");
    }),
  ]);
  return { line: output.toString().trim(), stop };
}
async function site() {
  const files = new Map();
  for (const name of ["bootstrap", "legacy"])
    files.set(
      "/" + name + ".js",
      await readFile(join(cwd, "dist/browser", name, "v1.1.0.js")),
    );
  const server = createServer((req, res) => {
    const script = files.get(req.url);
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
async function processed(n) {
  for (let i = 0; i < 100; i++) {
    if (
      (await count("jobs WHERE status='done'")) === n &&
      (n === 2 || (await count("outbox WHERE sent_at IS NOT NULL")) === 1)
    )
      return;
    await wait(100);
  }
  throw Error("Fila incompleta para " + n + " eventos");
}
try {
  await prepareAccounts();
  const original = await site(),
    copy = await site();
  const { line: url } = await start("admin/start", { ADMIN_PORT: "0" });
  const browser = await chromium.launch();
  cleanup.unshift(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  page.setDefaultTimeout(7000);
  assert.equal((await page.request.get(url + "/projects")).status(), 401);
  await page.goto(url);
  await page
    .getByLabel("Chave local")
    .fill(
      (await readFile(join(cwd, ".local/private-admin.key"), "utf8")).trim(),
    );
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByRole("heading", { name: "Dashboard" }).waitFor();
  const get = async (path) => (await page.request.get(url + path)).json();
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
  const ingestion = {
    INGESTION_INSTALLATION_ID: installation,
    INGESTION_COPY_ORIGIN: copy,
    INGESTION_PORT: "0",
  };
  const worker = {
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
  await db.query("REVOKE INSERT(event_id) ON jobs FROM t_ingest");
  refuse("public/ingestion", ingestion);
  await db.query("GRANT INSERT(event_id) ON jobs TO t_ingest");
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
  const { line: base } = await start("public/ingestion", ingestion);
  const endpoint = base + "/v1/observations";
  assert.equal((await fetch(base + "/report")).status, 404);
  worker.WORKER_SMTP_PORT = (await start("worker/receipts", collector)).line;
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
  await start("worker/start", worker);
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
  console.log(
    "T6 conjunto aprovado com seis eventos e um único recibo após reinício.",
  );
} finally {
  for (const close of cleanup)
    await close().catch(() => {
      process.exitCode = 1;
      console.error("Falha ao encerrar recurso T6.");
    });
}
