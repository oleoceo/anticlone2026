import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { test, expect, vi } from "vitest";
import nodemailer from "nodemailer";
import { lab } from "../apps/lab/index.js";
import { brevoTransport } from "../apps/worker/brevo.js";
import { processOne, deliverOne } from "../apps/worker/index.js";
import { recordReceipt } from "../apps/worker/attempts.js";
import { listAlerts } from "../apps/admin/alerts.js";
import { listIncidents } from "../apps/admin/incidents.js";
import { listNotifications } from "../apps/admin/notification-history.js";

const env = {
  SMTP_HOST: "smtp-relay.brevo.com",
  SMTP_PORT: "587",
  SMTP_REQUIRE_TLS: "true",
  SMTP_USER: "test",
  SMTP_PASSWORD: "synthetic",
  SMTP_FROM: "from@example.test",
  SMTP_TO: "to@example.test",
};
test("T3 • Brevo recusa configuração incompleta, outro relay e múltiplos destinatários", () => {
  for (const invalid of [
    { SMTP_PASSWORD: "" },
    { SMTP_PORT: "25" },
    { SMTP_HOST: "example.test" },
    { SMTP_REQUIRE_TLS: "false" },
    { SMTP_TO: "a@example.test,b@example.test" },
    { SMTP_FROM: "x@example.test\nBcc:y@example.test" },
  ])
    expect(() => brevoTransport({ ...env, ...invalid })).toThrow();
});
test.each([true, false])(
  "T3 • fila Brevo com aceite %s preserva pausa, origem e tentativa única",
  async (ok) => {
    if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
    const db = new Pool({ connectionString: process.env.DATABASE_URL });
    const local = await lab(db);
    try {
      const origin = local.urls[1];
      expect((await fetch(origin)).ok).toBe(true);
      const res = await fetch(local.endpoint, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          installationId: local.id,
          eventId: randomUUID(),
          schemaVersion: 1,
          source: "legacy",
          artifactVersion: "1.0.0",
          context: "http",
          origin,
        }),
      });
      expect(res.status).toBe(202);
      expect(await processOne(db, local.id, origin)).toBe(true);
      const other = randomUUID();
      await db.query("INSERT INTO installations(id,project_id) VALUES($1,$2)", [
        other,
        local.project,
      ]);
      await db.query(
        `UPDATE observations SET payload=payload || jsonb_build_object('observedAt','2025-01-01T00:00:00Z') WHERE installation_id=$1`,
        [local.id],
      );
      await db.query(
        `WITH extra AS (INSERT INTO observations(installation_id,source,event_id,payload)
      VALUES($1,'legacy',gen_random_uuid(),jsonb_build_object('origin',$2::text,'observedAt','2020-01-01T00:00:00Z')) RETURNING *)
      INSERT INTO incident_evidence(project_id,incident_id,installation_id,source,event_id)
      SELECT i.project_id,i.id,e.installation_id,e.source,e.event_id FROM extra e CROSS JOIN incidents i WHERE i.project_id=$3`,
        [other, origin, local.project],
      );
      const sendMail = vi.fn(async () => {
        if (!ok) throw Object.assign(Error("synthetic"), { code: "ETIMEDOUT" });
        return { accepted: [env.SMTP_TO], response: "250 queued" };
      });
      const factory = vi
        .spyOn(nodemailer, "createTransport")
        .mockReturnValue({ sendMail } as unknown as ReturnType<
          typeof nodemailer.createTransport
        >);
      const transport = brevoTransport(env);
      expect(factory).toHaveBeenCalledWith(
        expect.objectContaining({
          host: env.SMTP_HOST,
          port: 587,
          requireTLS: true,
          tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
        }),
      );
      const deliver = () => deliverOne(db, local.id, transport, origin);
      await db.query("UPDATE projects SET alerts_paused=true WHERE id=$1", [
        local.project,
      ]);
      expect(await deliver()).toBe(false);
      await db.query("UPDATE projects SET alerts_paused=false WHERE id=$1", [
        local.project,
      ]);
      expect(await deliverOne(db, local.id, transport, local.urls[0])).toBe(
        false,
      );
      expect(sendMail).not.toHaveBeenCalled();
      const results = await Promise.allSettled([deliver(), deliver()]);
      expect(results.filter((r) => r.status === "rejected")).toHaveLength(
        ok ? 0 : 1,
      );
      expect(await deliver()).toBe(false);
      expect(sendMail).toHaveBeenCalledTimes(1);
      expect(sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          from: env.SMTP_FROM,
          to: env.SMTP_TO,
          subject: "AntiClone • Incidente detectado",
          text: expect.stringContaining("2025-01-01T00:00:00.000Z"),
        }),
      );
      const {
        rows: [attempt],
      } = await db.query(
        "SELECT t.* FROM notification_attempts t JOIN outbox q ON q.id=t.outbox_id WHERE q.installation_id=$1",
        [local.id],
      );
      expect(attempt).toMatchObject({
        recipient: "brevo",
        state: ok ? "accepted" : "uncertain",
        receipt_at: null,
      });
      expect(await recordReceipt(db, local.id, attempt.token, origin)).toBe(
        false,
      );
      const delivery = ok ? "Aceito pela Brevo" : "Sem confirmação";
      expect(await listAlerts(db, local.project)).toMatchObject([{ delivery }]);
      expect(await listIncidents(db, local.project)).toMatchObject([
        { delivery },
      ]);
      const history = await listNotifications(db, { project: local.project });
      expect(history).toMatchObject({
        items: [{ delivery, recipient: "brevo" }],
      });
      expect(JSON.stringify(history)).not.toContain(env.SMTP_TO);
    } finally {
      vi.restoreAllMocks();
      await local.close();
      await db.end();
    }
  },
);
