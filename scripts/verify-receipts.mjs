// Standalone loopback processes in the extracted T6 package.
import { createConnection } from "node:net";
import { processOne } from "./dist/apps/worker/index.js";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { Pool } from "pg";
import nodemailer from "nodemailer";

const connectionString = process.env.DATABASE_URL;
if (
  !/^postgresql:\/\/postgres:[0-9a-f]{40}@127\.0\.0\.1:[0-9]{1,5}\/worker_check$/.test(
    connectionString,
  )
)
  throw Error("Ambiente T6 obrigatório");
const db = new Pool({ connectionString });
const id = crypto.randomUUID();
const original = "http://127.0.0.1:6330";
const copy = "http://127.0.0.1:6331";
const config = {
  DATABASE_URL: connectionString,
  WORKER_INSTALLATION_ID: id,
  WORKER_COPY_ORIGIN: copy,
  WORKER_SMTP_PORT: "0",
};
async function start(entry, env) {
  const child = spawn(process.execPath, ["dist/apps/worker/" + entry + ".js"], {
    env,
    timeout: 20000,
    killSignal: "SIGKILL",
  });
  const exit = once(child, "exit");
  const [line] = await Promise.race([
    once(child.stdout, "data"),
    exit.then(() => {
      throw Error("Inicialização da fila ou do coletor falhou");
    }),
  ]);
  return {
    line: line.toString().trim(),
    async stop() {
      child.kill("SIGTERM");
      assert.deepEqual(await exit, [0, null]);
    },
  };
}
async function seed(installation, origin) {
  const owner = crypto.randomUUID();
  await db.query(
    "INSERT INTO projects(id,name,original_origin) VALUES($1,'Coletor T6',$2)",
    [owner, original],
  );
  await db.query("INSERT INTO installations(id,project_id) VALUES($1,$2)", [
    installation,
    owner,
  ]);
  await db.query(
    "INSERT INTO observations(installation_id,source,event_id,payload) VALUES($1,'legacy',gen_random_uuid(),jsonb_build_object('context','http','origin',$2::text))",
    [installation, origin],
  );
  return owner;
}
async function attempt() {
  return (
    await db.query(
      "SELECT t.token,t.state,t.receipt_at IS NOT NULL AS received,o.sent_at IS NOT NULL AS sent FROM notification_attempts t JOIN outbox o ON o.id=t.outbox_id WHERE o.installation_id=$1",
      [id],
    )
  ).rows;
}
try {
  const project = await seed(id, copy);
  const sink = await start("receipts", config);
  const clients = [];
  let interrupted;
  try {
    assert.match(sink.line, /^[1-9][0-9]{0,4}$/);
    const port = Number(sink.line);
    const worker = await start("start", {
      ...config,
      SERVICE_BINDING: JSON.stringify({
        project,
        installation: id,
        original,
        copy,
      }),
      WORKER_SMTP_PORT: sink.line,
    });
    try {
      for (let i = 0; i < 100 && !(await attempt())[0]?.sent; i++)
        await wait(50);
    } finally {
      await worker.stop();
    }
    const rows = await attempt();
    assert.equal(rows.length, 1);
    assert.ok(rows[0].received && rows[0].sent && rows[0].state === "accepted");
    const send = nodemailer.createTransport({
      host: "127.0.0.1",
      port,
      secure: false,
      ignoreTLS: true,
      connectionTimeout: 2000,
      socketTimeout: 3000,
    });
    const message = {
      from: "worker@example.test",
      to: "owner@example.test",
      messageId: "<" + rows[0].token + "@example.test>",
      text: "Teste local",
    };
    async function reject(change, command = "DATA") {
      await assert.rejects(
        send.sendMail({ ...message, ...change }),
        (error) => error.responseCode === 550 && error.command === command,
      );
    }
    await reject({});
    assert.ok(JSON.stringify(await attempt()) === JSON.stringify(rows));
    async function reserve(installation, origin) {
      await db.query(
        "UPDATE incidents SET closed_at=statement_timestamp() WHERE project_id=(SELECT project_id FROM installations WHERE id=$1) AND closed_at IS NULL",
        [installation],
      );
      await db.query(
        "INSERT INTO observations(installation_id,source,event_id,payload) VALUES($1,'legacy',gen_random_uuid(),jsonb_build_object('context','http','origin',$2::text))",
        [installation, origin],
      );
      assert.equal(await processOne(db, installation, origin), true);
      const {
        rows: [row],
      } = await db.query(
        `WITH claim AS (
        UPDATE outbox SET attempted_at=statement_timestamp() WHERE installation_id=$1 AND attempted_at IS NULL RETURNING id,attempted_at
      ) INSERT INTO notification_attempts(outbox_id,recipient,attempted_at)
      SELECT id,'owner@example.test',attempted_at FROM claim RETURNING token`,
        [installation],
      );
      return "<" + row.token + "@example.test>";
    }
    const other = crypto.randomUUID();
    await seed(other, copy);
    await reject({ messageId: await reserve(other, copy) });
    await reject({ messageId: await reserve(id, "http://127.0.0.1:6332") });
    message.messageId = await reserve(id, copy);
    await reject({ to: "other@example.test" }, "RCPT TO");
    await reject({ from: "other@example.test" }, "MAIL FROM");
    await reject({
      messageId: "<probe-" + crypto.randomUUID() + "@example.test>",
    });
    await reject({
      raw: "Message-ID: " + message.messageId + "\r\n continuation\r\n\r\nTest",
      envelope: { from: message.from, to: message.to },
    });
    const unconfirmed = async () =>
      (
        await db.query(
          "SELECT FROM notification_attempts t JOIN outbox q ON q.id=t.outbox_id WHERE q.installation_id IN ($1,$2) AND t.receipt_at IS NULL",
          [id, other],
        )
      ).rowCount;
    assert.equal(await unconfirmed(), 3);
    await send.sendMail(message);
    await reject({});
    assert.equal(await unconfirmed(), 2);
    // Leave one idle connection and an unfinished DATA command at SIGTERM.
    interrupted = await reserve(id, copy);
    async function connect() {
      const socket = createConnection({ host: "127.0.0.1", port });
      clients.push(socket);
      socket.setTimeout(5000, () => socket.destroy());
      await reply(socket, 220);
      return socket;
    }
    async function reply(socket, status) {
      const [data] = await once(socket, "data");
      assert.equal(Number(data.toString().slice(0, 3)), status);
    }
    await connect();
    const partial = await connect();
    for (const [line, status] of [
      ["HELO worker.example.test", 250],
      ["MAIL FROM:<worker@example.test>", 250],
      ["RCPT TO:<owner@example.test>", 250],
      ["DATA", 354],
    ]) {
      partial.write(line + "\r\n");
      await reply(partial, status);
    }
    partial.write("Message-ID: " + interrupted + "\r\n\r\nunfinished");
  } finally {
    try {
      await sink.stop();
    } finally {
      for (const socket of clients) socket.destroy();
    }
  }
  assert.equal(
    (
      await db.query(
        "SELECT FROM notification_attempts WHERE token=$1 AND receipt_at IS NULL AND state='pending'",
        [interrupted.slice(1, 37)],
      )
    ).rowCount,
    1,
  );
  console.log(
    "T6 coleta independente, isolamento, repetição e encerramento aprovados.",
  );
} finally {
  await db.end();
}
