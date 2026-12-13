import nodemailer from "nodemailer";
import type { Pool } from "pg";

const loopback = "127.0.0.1";

interface Job {
  id: string;
  source: string;
  event_id: string;
  project_id: string;
  original_origin: string;
  payload: { context?: unknown; origin?: unknown };
}

function isVerifiedCopy(job: Job, verified: string): boolean {
  if (job.payload.context !== "http" || job.payload.origin !== verified)
    return false;
  const copy = URL.parse(verified);
  const original = URL.parse(job.original_origin);
  return (
    copy !== null &&
    copy.origin === verified &&
    copy.protocol === "http:" &&
    copy.hostname === loopback &&
    Number(copy.port) > 0 &&
    original !== null &&
    ["http:", "https:"].includes(original.protocol) &&
    original.origin !== verified
  );
}

export async function processOne(
  db: Pool,
  installationId: string,
  verifiedCopyOrigin: string,
): Promise<boolean> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [job],
    } = await client.query<Job>(
      `SELECT j.id, j.source, j.event_id, i.project_id, p.original_origin, o.payload
       FROM jobs j
       JOIN observations o USING (installation_id, source, event_id)
       JOIN installations i ON i.id = j.installation_id
       JOIN projects p ON p.id = i.project_id
       WHERE j.installation_id = $1 AND j.status = 'pending'
         AND j.available_at <= statement_timestamp()
       ORDER BY j.available_at, j.id
       LIMIT 1 FOR UPDATE OF j SKIP LOCKED`,
      [installationId],
    );

    if (job && isVerifiedCopy(job, verifiedCopyOrigin)) {
      await client.query(
        `WITH active AS (
           INSERT INTO incidents (project_id, hostname)
           SELECT $1::uuid, $2::text
           WHERE NOT EXISTS (
             SELECT 1 FROM incident_evidence
             WHERE installation_id = $3 AND source = $4 AND event_id = $5
           )
           ON CONFLICT (project_id, lower(rtrim(hostname, '.') COLLATE "C"))
             WHERE closed_at IS NULL
           DO UPDATE SET hostname = incidents.hostname
           RETURNING id
         ), evidence AS (
           INSERT INTO incident_evidence (project_id, incident_id, installation_id, source, event_id)
           SELECT $1, id, $3, $4, $5 FROM active
           RETURNING incident_id
         )
         INSERT INTO outbox (incident_id, type, installation_id)
         SELECT incident_id, 'initial', $3 FROM evidence
         ON CONFLICT (incident_id, type) DO NOTHING`,
        [job.project_id, loopback, installationId, job.source, job.event_id],
      );
    }
    if (job) {
      await client.query("UPDATE jobs SET status = 'done' WHERE id = $1", [
        job.id,
      ]);
    }
    await client.query("COMMIT");
    return Boolean(job);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function deliverOne(
  db: Pool,
  installationId: string,
  smtpPort: number,
): Promise<boolean> {
  if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535)
    throw new RangeError("Invalid SMTP port");

  // Commit the claim before SMTP. An unfinished attempt needs reconciliation.
  const {
    rows: [alert],
  } = await db.query<{ id: string; incident_id: string }>(
    `UPDATE outbox SET attempted_at = statement_timestamp()
     WHERE id = (
       SELECT id FROM outbox
       WHERE installation_id = $1 AND type = 'initial'
         AND attempted_at IS NULL AND sent_at IS NULL
       ORDER BY created_at, id
       LIMIT 1 FOR UPDATE SKIP LOCKED
     )
     RETURNING id, incident_id`,
    [installationId],
  );
  if (!alert) return false;

  const smtp = nodemailer.createTransport({
    host: loopback,
    port: smtpPort,
    secure: false,
    ignoreTLS: true,
    name: "worker.example.test",
  });
  await smtp.sendMail({
    from: "worker@example.test",
    to: "owner@example.test",
    messageId: `<${alert.id}@example.test>`,
    subject: "AntiClone • Cópia confirmada no laboratório",
    text: `Incidente ${alert.incident_id} no host ${loopback}.`,
  });
  await db.query(
    "UPDATE outbox SET sent_at = statement_timestamp() WHERE id = $1",
    [alert.id],
  );
  return true;
}
