import { readFile } from "node:fs/promises";
// Run via stdin in the extracted package against the disposable T6 database.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { Pool } from "pg";
import { SMTPServer } from "smtp-server";
import { localReceipt } from "./dist/apps/lab/smtp.js";
import { deliverOne } from "./dist/apps/worker/index.js";
import {
  recordReceipt,
  reconcileReceipts,
} from "./dist/apps/worker/attempts.js";

const connectionString = process.env.DATABASE_URL;
if (
  !/^postgresql:\/\/postgres:[0-9a-f]{40}@127\.0\.0\.1:[0-9]{1,5}\/worker_check$/.test(
    connectionString,
  )
)
  throw Error("Ambiente T6 obrigatório");
const db = new Pool({ connectionString });
const original = "http://127.0.0.1:4330",
  copy = "http://127.0.0.1:4331";
const project = crypto.randomUUID(),
  id = crypto.randomUUID(),
  other = crypto.randomUUID();
let messages = 0;
let worker;
const smtp = new SMTPServer({
  closeTimeout: 500,
  disabledCommands: ["AUTH", "STARTTLS"],
  disableReverseLookup: true,
  onData(stream, _, done) {
    let data = "";
    stream.on("data", (chunk) => (data += chunk));
    stream.on("end", async () => {
      messages++;
      const receipt = localReceipt(data);
      try {
        if (
          !receipt ||
          receipt.test ||
          !(await recordReceipt(db, id, receipt.id))
        )
          return done(Error("Recibo inválido"));
        // Kill after the durable receipt, before acknowledging the DATA command.
        if (messages === 1) worker.kill("SIGKILL");
        done();
      } catch {
        done(Error("Falha no recibo"));
      }
    });
  },
});
const args = ["dist/apps/worker/start.js"];
const env = {
  SERVICE_BINDING: JSON.stringify({
    project,
    installation: id,
    original,
    copy,
  }),
  DATABASE_URL: connectionString,
  WORKER_INSTALLATION_ID: id,
  WORKER_COPY_ORIGIN: copy,
};
function start() {
  worker = spawn(process.execPath, args, {
    env,
    timeout: 15000,
    killSignal: "SIGKILL",
  });
  return once(worker, "exit");
}
async function pending() {
  return (await db.query("SELECT FROM jobs WHERE status='pending'")).rowCount;
}
try {
  await db.query(
    "INSERT INTO projects(id,name,original_origin) VALUES($1,'Fila T6',$2)",
    [project, original],
  );
  await db.query(
    "INSERT INTO installations(id,project_id) VALUES($1,$3),($2,$3)",
    [id, other, project],
  );
  // Empty installation only. No alert can reach an external relay in this check.
  const external = {
    ...env,
    WORKER_TRANSPORT: "brevo",
    SMTP_HOST: "smtp-relay.brevo.com",
    SMTP_PORT: "587",
    SMTP_REQUIRE_TLS: "true",
    SMTP_FROM: "from@example.test",
    SMTP_TO: "to@example.test",
    SMTP_USER: "synthetic",
    SMTP_PASSWORD: "synthetic",
  };
  await db.query(`ALTER TABLE notification_attempts DROP CONSTRAINT notification_attempts_recipient_check,
    ADD CONSTRAINT notification_attempts_recipient_check CHECK (recipient='owner@example.test')`);
  function refuse(config) {
    const child = spawnSync(process.execPath, args, {
      env: config,
      timeout: 5000,
      killSignal: "SIGKILL",
    });
    assert.equal(child.status, 1);
    assert.equal(child.stdout.length, 0);
  }
  refuse(external);
  assert.equal(await pending(), 0);
  assert.equal(
    (await db.query("SELECT FROM notification_attempts")).rowCount,
    0,
  );
  await db.query(await readFile("db/031.sql", "utf8"));
  refuse({ ...external, SMTP_PASSWORD: "" });
  refuse({ ...external, WORKER_SMTP_PORT: "587" });
  const probe = spawn(process.execPath, args, {
    env: external,
    timeout: 10000,
    killSignal: "SIGKILL",
  });
  const closed = once(probe, "exit");
  const [ready] = await Promise.race([
    once(probe.stdout, "data"),
    closed.then(() => {
      throw Error("Fila indisponível");
    }),
  ]);
  assert.equal(ready.toString().trim(), "Fila local pronta.");
  probe.kill("SIGTERM");
  assert.deepEqual(await closed, [0, null]);
  // Outside-scope controls must be present before the scoped listener starts.
  const outside = "http://127.0.0.1:4444";
  for (const [installation, origin] of [
    [other, copy],
    [id, outside],
  ]) {
    await db.query(
      "INSERT INTO observations(installation_id,source,event_id,payload) VALUES ($1,'legacy',gen_random_uuid(),jsonb_build_object('context','http','origin',$2::text))",
      [installation, origin],
    );
  }
  await db.query(
    `INSERT INTO active_session_links(project_id,installation_id,origin,lookup_hash,session_hash,expires_at)
    SELECT $1,installation,origin,repeat('1',64),repeat('2',64),statement_timestamp()-interval '1 second'
    FROM (VALUES ($2::uuid,$3::text),($4::uuid,$5::text),($4,$3),($4,$6::text)) AS links(installation,origin)`,
    [project, other, copy, id, outside, original],
  );
  const config = {
    DATABASE_URL: connectionString,
    SERVICE_BINDING: env.SERVICE_BINDING,
    INGESTION_INSTALLATION_ID: id,
    INGESTION_COPY_ORIGIN: copy,
    INGESTION_PORT: "0",
  };
  const entry = ["dist/apps/public/ingestion.js"];
  for (const bad of [
    { INGESTION_COPY_ORIGIN: original },
    { INGESTION_COPY_ORIGIN: "https://outside.test" },
    { INGESTION_INSTALLATION_ID: crypto.randomUUID() },
    { INGESTION_PORT: "65536" },
  ]) {
    const result = spawnSync(process.execPath, entry, {
      env: { ...config, ...bad },
      timeout: 5000,
      killSignal: "SIGKILL",
    });
    assert.equal(result.status, 1);
    assert.equal(result.stdout.length, 0);
  }
  const api = spawn(process.execPath, entry, {
    env: config,
    timeout: 20000,
    killSignal: "SIGKILL",
  });
  const stopped = once(api, "exit");
  try {
    const [line] = await Promise.race([
      once(api.stdout, "data"),
      stopped.then(() => {
        throw Error("Ingestão indisponível");
      }),
    ]);
    const url = line.toString().trim();
    assert.match(url, /^http:\/\/127\.0\.0\.1:[0-9]+$/);
    const status = async (path) => (await fetch(url + path)).status;
    assert.equal(await status("/live"), 200);
    assert.equal(await status("/ready"), 200);
    assert.equal(await status("/report"), 404);
    const post = async (path, body, origin) =>
      fetch(url + path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(origin ? { Origin: origin } : {}),
        },
        body: JSON.stringify(body),
      });
    const sessionId = crypto.randomUUID();
    const payload = {
      installationId: id,
      eventId: crypto.randomUUID(),
      schemaVersion: 1,
      source: "legacy",
      artifactVersion: "1.0.0",
      context: "http",
      origin: copy,
      sessionId,
    };
    const obs = "/events",
      heartbeat = "/v1/sessions/heartbeat";
    for (const [change, origin] of [
      [{}, undefined],
      [{}, original],
      [{ origin: outside }, outside],
      [{ installationId: other }, copy],
      [{ artifactVersion: "1.1.0", pagePath: "/vendas" }, copy],
    ]) {
      const response = await post(obs, { ...payload, ...change }, origin);
      assert.equal(response.status, 403);
      if (origin === outside)
        assert.equal(response.headers.get("access-control-allow-origin"), null);
    }
    assert.equal(await pending(), 2);
    let expires;
    for (let i = 0; i < 2; i++) {
      const response = await post(obs, payload, copy);
      assert.equal(response.status, 202);
      assert.equal(response.headers.get("access-control-allow-origin"), copy);
      const links = await db.query(
        "SELECT expires_at::text FROM active_session_links WHERE installation_id=$1 AND origin=$2",
        [id, copy],
      );
      assert.equal(links.rowCount, 1);
      if (i === 0) expires = links.rows[0].expires_at;
      else assert.equal(links.rows[0].expires_at, expires);
    }
    const beat = { installationId: id, sessionId };
    assert.equal((await post(heartbeat, beat, copy)).status, 204);
    assert.equal((await post(heartbeat, beat, outside)).status, 400);
    assert.equal(
      (await post(heartbeat, { ...beat, installationId: other }, copy)).status,
      400,
    );
    await db.query("UPDATE projects SET archived=true WHERE id=$1", [project]);
    assert.equal(await status("/ready"), 503);
    assert.equal(
      (await post(obs, { ...payload, eventId: crypto.randomUUID() }, copy))
        .status,
      403,
    );
    assert.equal((await post(heartbeat, beat, copy)).status, 403);
    await db.query("UPDATE projects SET archived=false WHERE id=$1", [project]);
    assert.equal(await status("/ready"), 200);
    const expired = await db.query(
      "SELECT installation_id,origin FROM active_session_links WHERE expires_at<now() ORDER BY origin",
    );
    assert.deepEqual(expired.rows, [
      { installation_id: other, origin: copy },
      { installation_id: id, origin: outside },
    ]);
    assert.equal(
      (
        await db.query(
          "SELECT FROM observations WHERE event_id=$1 AND session_hash IS NOT NULL AND NOT(payload ? 'sessionId')",
          [payload.eventId],
        )
      ).rowCount,
      1,
    );
  } finally {
    api.kill("SIGTERM");
    assert.deepEqual(await stopped, [0, null]);
  }
  console.log("T6 ingestão HTTP por instalação e sessão aprovada.");
  assert.equal(await pending(), 3);
  await new Promise((resolve, reject) => {
    smtp.once("error", reject);
    smtp.listen(0, "127.0.0.1", resolve);
  });
  env.WORKER_SMTP_PORT = String(smtp.server.address().port);
  for (const bad of [
    { WORKER_COPY_ORIGIN: original },
    { WORKER_COPY_ORIGIN: "https://outside.test" },
    { WORKER_INSTALLATION_ID: crypto.randomUUID() },
    { WORKER_SMTP_PORT: "0" },
  ]) {
    const result = spawnSync(process.execPath, args, {
      env: { ...env, ...bad },
      timeout: 5000,
      killSignal: "SIGKILL",
    });
    assert.equal(result.status, 1);
    assert.equal(result.stdout.length, 0);
  }
  assert.equal(await pending(), 3);
  assert.deepEqual(await start(), [null, "SIGKILL"]);
  assert.equal(messages, 1);
  assert.equal(
    (
      await db.query(
        "SELECT FROM notification_attempts WHERE receipt_at IS NOT NULL AND state='pending'",
      )
    ).rowCount,
    1,
  );
  await db.query(
    "INSERT INTO observations(installation_id,source,event_id,payload) VALUES ($1,'runtime',gen_random_uuid(),jsonb_build_object('context','http','origin',$2::text))",
    [id, copy],
  );
  const foreign = crypto.randomUUID();
  await db.query(
    "INSERT INTO projects(id,name,original_origin) VALUES($1,'Outro T6',$2)",
    [foreign, original],
  );
  const protectedIds = [];
  for (const [owner, installation, origin, state] of [
    [foreign, id, null, "ready"],
    [foreign, id, null, "receipt"],
    [project, other, copy, "receipt"],
    [project, id, copy, "pending"],
    [project, id, "http://127.0.0.1:4444", "ready"],
    [project, id, "http://127.0.0.1:4444", "receipt"],
  ]) {
    const incident = crypto.randomUUID(),
      alert = crypto.randomUUID();
    protectedIds.push(alert);
    await db.query(
      "INSERT INTO incidents(id,project_id,hostname,closed_at) VALUES($1,$2,'127.0.0.1',statement_timestamp())",
      [incident, owner],
    );
    if (origin) {
      const event = crypto.randomUUID();
      await db.query(
        "INSERT INTO observations(installation_id,source,event_id,payload) VALUES ($1,'runtime',$2,jsonb_build_object('context','http','origin',$3::text))",
        [installation, event, origin],
      );
      await db.query("UPDATE jobs SET status='done' WHERE event_id=$1", [
        event,
      ]);
      await db.query(
        "INSERT INTO incident_evidence(project_id,incident_id,installation_id,source,event_id) VALUES($1,$2,$3,'runtime',$4)",
        [owner, incident, installation, event],
      );
    }
    await db.query(
      "INSERT INTO outbox(id,incident_id,installation_id,attempted_at) VALUES($1,$2,$3,CASE WHEN $4::boolean THEN statement_timestamp() END)",
      [alert, incident, installation, state !== "ready"],
    );
    if (state !== "ready")
      await db.query(
        "INSERT INTO notification_attempts(outbox_id,recipient,attempted_at,receipt_at) SELECT id,'owner@example.test',attempted_at,CASE WHEN $2::boolean THEN statement_timestamp() END FROM outbox WHERE id=$1",
        [alert, state === "receipt"],
      );
  }
  const snapshot = async () =>
    (
      await db.query(
        "SELECT to_jsonb(o) AS alert,to_jsonb(t) AS attempt FROM outbox o LEFT JOIN notification_attempts t ON t.outbox_id=o.id WHERE o.id=ANY($1) ORDER BY o.id",
        [protectedIds],
      )
    ).rows;
  const before = await snapshot();
  assert.equal(before.length, 6);
  const exit = start();
  for (let i = 0; i < 100 && (await pending()) !== 2; i++) await wait(50);
  assert.equal(await pending(), 2);
  worker.kill("SIGTERM");
  assert.deepEqual(await exit, [0, null]);
  assert.equal(messages, 1);
  assert.ok(JSON.stringify(await snapshot()) === JSON.stringify(before));
  const pendingOrigins = (
    await db.query(
      "SELECT installation_id,payload->>'origin' AS origin FROM jobs JOIN observations USING(installation_id,source,event_id) WHERE status='pending' ORDER BY origin",
    )
  ).rows;
  assert.deepEqual(pendingOrigins, [
    { installation_id: other, origin: copy },
    { installation_id: id, origin: "http://127.0.0.1:4444" },
  ]);
  assert.equal(
    (
      await db.query(
        "SELECT FROM incident_evidence e JOIN incidents i ON i.id=e.incident_id WHERE i.closed_at IS NULL",
      )
    ).rowCount,
    2,
  );
  assert.equal((await db.query("SELECT FROM outbox")).rowCount, 7);
  assert.equal(
    (
      await db.query(
        "SELECT FROM notification_attempts t JOIN outbox o ON t.outbox_id=o.id WHERE t.via='receipt' AND t.state='accepted' AND o.sent_at=t.receipt_at",
      )
    ).rowCount,
    1,
  );
  // Legacy lab calls omit the optional origin. Isolate the project guard.
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("UPDATE projects SET alerts_paused=true WHERE id=$1", [
      project,
    ]);
    assert.equal(
      await deliverOne(client, id, Number(env.WORKER_SMTP_PORT)),
      false,
    );
    await reconcileReceipts(client);
    assert.equal(
      (
        await client.query(
          "SELECT FROM outbox WHERE id=ANY($1) AND sent_at IS NULL",
          [protectedIds.slice(0, 2)],
        )
      ).rowCount,
      2,
    );
    assert.equal(
      (
        await client.query(
          "SELECT FROM outbox WHERE id=$1 AND sent_at IS NOT NULL",
          [protectedIds[2]],
        )
      ).rowCount,
      1,
    );
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
  console.log(
    "T6 fila isolada, recuperação de recibo e reinício sem reenvio aprovados.",
  );
} finally {
  if (worker && worker.exitCode === null && !worker.signalCode)
    worker.kill("SIGKILL");
  if (smtp.server.listening) smtp.close();
  await db.end();
}
