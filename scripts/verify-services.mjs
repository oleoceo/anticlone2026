import assert from "node:assert/strict";
import { spawn } from "node:child_process";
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
async function start(entry, env) {
  const child = spawn(process.execPath, ["dist/apps/" + entry + ".js"], {
    cwd,
    env: { DATABASE_URL: connectionString, ...env },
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
  const { line: base } = await start("public/ingestion", {
    INGESTION_INSTALLATION_ID: installation,
    INGESTION_COPY_ORIGIN: copy,
    INGESTION_PORT: "0",
  });
  const endpoint = base + "/v1/observations";
  assert.equal((await fetch(base + "/report")).status, 404);
  const worker = {
    WORKER_INSTALLATION_ID: installation,
    WORKER_COPY_ORIGIN: copy,
    WORKER_SMTP_PORT: "0",
  };
  worker.WORKER_SMTP_PORT = (await start("worker/receipts", worker)).line;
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
