import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { request } from "node:http";
import { setTimeout as wait } from "node:timers/promises";

function port(value) {
  assert.ok(typeof value === "string" && /^[1-9][0-9]{0,4}$/.test(value));
  assert.ok(Number(value) <= 65535);
  return Number(value);
}

async function submit(upstream, host, event) {
  const body = JSON.stringify(event);
  const response = await new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: "127.0.0.1",
        port: upstream,
        path: "/events",
        method: "POST",
        agent: false,
        signal: AbortSignal.timeout(3000),
        headers: {
          Host: host,
          Origin: event.origin,
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
        },
      },
      async (res) => {
        try {
          const chunks = [];
          for await (const chunk of res) chunks.push(chunk);
          resolve({
            status: res.statusCode,
            origin: res.headers["access-control-allow-origin"],
            body: Buffer.concat(chunks).toString("utf8"),
          });
        } catch (error) {
          reject(error);
        }
      },
    );
    req.once("error", reject);
    req.end(body);
  });
  assert.equal(response.status, 202, event.source);
  assert.equal(response.origin, event.origin);
  assert.deepEqual(JSON.parse(response.body), { accepted: true });
}

export async function checkHttpsRecovery({ db, scope, start }) {
  const { project, installation, original, copy } = scope;
  const hosts = [
    "runtime-recovery.example.test",
    "legacy-recovery.example.test",
  ];
  const env = {
    HOMOLOGATION_ORIGINS: [original, copy].join(","),
    SERVICE_BINDING: JSON.stringify({ project, installation, original, copy }),
  };
  const worker = {
    ...env,
    WORKER_INSTALLATION_ID: installation,
    WORKER_COPY_ORIGIN: copy,
    WORKER_TRANSPORT: "local",
  };

  const jobs = async () =>
    (
      await db.query(
        `SELECT j.source, j.event_id, j.status, o.payload
         FROM public.jobs j
         JOIN public.observations o USING (installation_id, source, event_id)
         WHERE j.installation_id = $1
         ORDER BY j.source COLLATE "C", j.event_id`,
        [installation],
      )
    ).rows;
  const assertNoIncidents = async () => {
    const { rows } = await db.query(
      "SELECT 1 FROM public.incidents WHERE project_id = $1 LIMIT 1",
      [project],
    );
    assert.equal(rows.length, 0, "A observação HTTPS abriu incidente");
  };

  assert.deepEqual(await jobs(), []);
  await assertNoIncidents();
  const stops = [];
  const errors = [];
  try {
    const ingestion = await start("public/ingestion", {
      ...env,
      INGESTION_INSTALLATION_ID: installation,
      INGESTION_COPY_ORIGIN: copy,
      INGESTION_PORT: "0",
      INGESTION_PROXY_PORT: "0",
      INGESTION_TLS_HOSTS: hosts.join(","),
    });
    stops.push(ingestion.stop);
    const upstream = port(ingestion.second);
    const receipts = await start("worker/receipts", {
      ...worker,
      RECEIPT_MODE: "scoped",
      WORKER_SMTP_PORT: "0",
    });
    stops.push(receipts.stop);
    port(receipts.line);
    const consumer = await start("worker/start", {
      ...worker,
      WORKER_SMTP_PORT: receipts.line,
    });
    stops.push(consumer.stop);

    const events = ["runtime", "legacy"].map((source) => ({
      schemaVersion: 1,
      eventId: randomUUID(),
      installationId: installation,
      source,
      artifactVersion: "1.2.0",
      context: "https",
      origin: copy,
    }));
    for (const [index, event] of events.entries())
      await submit(upstream, hosts[index], event);

    const deadline = performance.now() + 10000;
    let rows = await jobs();
    while (
      !(
        rows.length === events.length &&
        rows.every((row) => row.status === "done")
      ) &&
      performance.now() < deadline
    ) {
      await wait(100);
      rows = await jobs();
    }
    assert.deepEqual(
      rows,
      [...events].reverse().map((payload) => ({
        source: payload.source,
        event_id: payload.eventId,
        status: "done",
        payload,
      })),
    );
    await assertNoIncidents();
  } catch (error) {
    errors.push(error);
  } finally {
    for (const stop of stops.reverse()) {
      try {
        await stop();
      } catch (error) {
        errors.push(error);
      }
    }
  }
  if (errors.length === 1) throw errors[0];
  if (errors.length)
    throw new AggregateError(errors, "Falha na recuperação HTTPS");
}
