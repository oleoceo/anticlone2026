import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
import { Pool } from "pg";
import { deliverOne } from "./dist/apps/worker/index.js";

const installation = "53000000-0000-4000-8000-000000000153";

async function snapshot(db) {
  const { rows } = await db.query(
    `SELECT q.incident_id, q.type, a.state, a.via, a.reason,
            q.sent_at IS NOT NULL AS sent, a.receipt_at IS NOT NULL AS receipt,
            q.attempted_at = a.attempted_at AS attempted,
            NOT p.archived AND NOT p.alerts_paused AND p.id = s.project_id AS active,
            to_jsonb(q)::text AS outbox, to_jsonb(a)::text AS attempt
       FROM public.outbox q
       JOIN public.installations s ON s.id = q.installation_id
       JOIN public.incidents i ON i.id = q.incident_id
       JOIN public.projects p ON p.id = i.project_id
       LEFT JOIN public.notification_attempts a ON a.outbox_id = q.id
      WHERE q.installation_id = $1
      ORDER BY q.id`,
    [installation],
  );
  assert.equal(rows.length, 3);
  assert.equal(new Set(rows.map((row) => row.incident_id)).size, 3);
  for (const row of rows) {
    assert.equal(row.type, "initial");
    assert.equal(row.active, true);
    // Uma tentativa já registrada impede nova reserva, mesmo sem envio confirmado.
    assert.equal(row.attempted, true);
    assert.equal(row.sent, row.state === "accepted");
    if (!row.sent) assert.equal(row.receipt, false);
  }
  assert.deepEqual(rows.map((row) => row.state).sort(), [
    "accepted",
    "pending",
    "uncertain",
  ]);
  assert.equal(rows.find((row) => row.state === "accepted").via, "smtp");
  assert.equal(
    rows.find((row) => row.state === "uncertain").reason,
    "transport",
  );
  return rows;
}

async function verify() {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString);
  assert.equal(new URL(connectionString).pathname, "/restore_check");
  const db = new Pool({ connectionString, max: 1 });
  try {
    const { rows } = await db.query("SELECT current_database() AS name");
    assert.equal(rows[0].name, "restore_check");
    const before = await snapshot(db);
    let connections = 0;
    const server = createServer((socket) => {
      connections++;
      socket.destroy();
    });
    try {
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const delivered = await deliverOne(
        db,
        installation,
        server.address().port,
      );
      const after = await snapshot(db);
      assert.equal(delivered, false);
      assert.deepEqual(after, before);
    } finally {
      if (server.listening)
        await new Promise((resolve) => server.close(resolve));
    }
    assert.equal(connections, 0);
  } finally {
    await db.end();
  }
}

try {
  await verify();
  console.log("T6: três alertas restaurados sem alterações ou conexões SMTP.");
} catch {
  console.error("T6: falha na verificação dos alertas restaurados.");
  process.exitCode = 1;
}
