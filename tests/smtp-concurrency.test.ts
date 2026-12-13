import { test, expect } from "vitest";
import { SMTPServer } from "smtp-server";
import type { AddressInfo } from "node:net";
import { Pool } from "pg";
import { lab } from "../apps/lab/index.js";
import { deliverOne } from "../apps/worker/index.js";
import { listAlerts } from "../apps/admin/alerts.js";
import { incidentDetails } from "../apps/admin/incidents.js";

test("T3 • dois workers, uma rejeição real no destinatário e nenhum reenvio", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const local = await lab(db);
  let calls = 0;
  const server = new SMTPServer({
    disabledCommands: ["AUTH", "STARTTLS"],
    disableReverseLookup: true,
    onRcptTo(_address, _session, done) {
      calls++;
      done(Object.assign(Error("SENTINELA_PRIVADA"), { responseCode: 550 }));
    },
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    await db.query(
      "WITH occurrence AS (INSERT INTO incidents(project_id,hostname) VALUES($1,'fixture.test') RETURNING id) INSERT INTO outbox(incident_id,installation_id) SELECT id,$2 FROM occurrence",
      [local.project, local.id],
    );
    const send = () =>
      deliverOne(db, local.id, (server.server.address() as AddressInfo).port);
    const results = await Promise.allSettled([send(), send()]);
    expect(results.map((r) => r.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    expect(await send()).toBe(false);
    expect(calls).toBe(1);
    const alerts = await listAlerts(db, local.project);
    expect(alerts).toHaveLength(1);
    const a = alerts![0];
    expect(a).toMatchObject({
      sentAt: null,
      delivery: "Rejeição permanente",
      failure: {
        kind: "rejected",
        stage: "recipient",
        smtpCode: 550,
        permanence: "permanent",
      },
    });
    const detail = await incidentDetails(db, local.project, a.incidentId);
    expect(detail?.delivery).toBe(a.delivery);
    const { rows } = await db.query(
      "SELECT * FROM notification_attempts WHERE outbox_id=$1",
      [a.id],
    );
    expect(rows).toHaveLength(1);
    expect(JSON.stringify([alerts, detail, rows])).not.toContain(
      "SENTINELA_PRIVADA",
    );
    expect(JSON.stringify([alerts, detail])).not.toContain(rows[0].token);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await local.close();
    await db.end();
  }
});
