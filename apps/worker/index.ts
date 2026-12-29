import type { BrevoTransport } from "./brevo.js";
import { initialMessage } from "./message.js";
import { deliveryScope, finishAttempt } from "./attempts.js";
import { classifySmtpFailure } from "../lab/smtp-failure.js";
import { recipient, sendLocal } from "../lab/smtp.js";
import type { Pool } from "pg";
import type { LocalScope } from "../public/session-links.js";

const loopback = "127.0.0.1";

interface Job {
  id: string;
  source: string;
  event_id: string;
  project_id: string;
  original_origin: string;
  alerts_paused: boolean;
  payload: {
    context?: unknown;
    origin?: unknown;
    artifactVersion?: unknown;
    pagePath?: unknown;
  };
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
  restrictOrigins = false,
  homologation?: LocalScope,
): Promise<boolean> {
  const client = await db.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    const {
      rows: [job],
    } = await client.query<Job>(
      `SELECT j.id, j.source, j.event_id, i.project_id, p.original_origin,
              (p.alerts_paused OR p.archived) AS alerts_paused, o.payload
       FROM jobs j
       JOIN observations o USING (installation_id, source, event_id)
       JOIN installations i ON i.id = j.installation_id
       JOIN projects p ON p.id = i.project_id
       WHERE j.installation_id = $1 AND j.status = 'pending'
         AND j.available_at <= statement_timestamp()
         AND (NOT $2::boolean OR (o.payload->>'origin') IN (p.original_origin,$3::text))
         AND ($4::uuid IS NULL OR (p.id=$4 AND p.original_origin=$5 AND NOT p.archived
              AND o.payload->>'context'='https'))
       ORDER BY j.available_at, j.id
       LIMIT 1 FOR UPDATE OF j SKIP LOCKED FOR SHARE OF p`,
      [
        installationId,
        restrictOrigins,
        verifiedCopyOrigin,
        homologation?.project ?? null,
        homologation?.original ?? null,
      ],
    );

    const path =
      job?.payload.artifactVersion === "1.1.0" &&
      (job.payload.pagePath === "/" || job.payload.pagePath === "/vendas")
        ? job.payload.pagePath
        : null;
    // A fresh snapshot after acquiring the project lock sees any preceding authorization.
    if (
      job &&
      isVerifiedCopy(job, verifiedCopyOrigin) &&
      !(
        await client.query(
          `SELECT 1 FROM public.authorized_origins WHERE project_id=$1 AND origin=$2
           UNION ALL SELECT 1 FROM public.authorized_paths WHERE project_id=$1 AND origin=$2 AND path=$3 LIMIT 1`,
          [job.project_id, verifiedCopyOrigin, path],
        )
      ).rowCount
    ) {
      await client.query(
        `WITH active AS (
           INSERT INTO incidents (project_id, hostname, alert_suppressed)
           SELECT $1::uuid, $2::text, $6::boolean
           WHERE NOT EXISTS (
             SELECT 1 FROM incident_evidence
             WHERE installation_id = $3 AND source = $4 AND event_id = $5
           )
           ON CONFLICT (project_id, lower(rtrim(hostname, '.') COLLATE "C"))
             WHERE closed_at IS NULL
           DO UPDATE SET hostname = incidents.hostname
           RETURNING id, alert_suppressed
         ), evidence AS (
           INSERT INTO incident_evidence (
             project_id, incident_id, installation_id, source, event_id,
             page_checked_at, page_id, page_served, page_archived
           )
           SELECT $1, a.id, $3, $4, $5,
                  CASE WHEN $7::text IS NOT NULL THEN statement_timestamp() END,
                  p.id, CASE WHEN p.id IS NOT NULL THEN p.first_served_at IS NOT NULL END,
                  p.archived
           FROM active a
           LEFT JOIN pages p ON p.project_id = $1 AND p.path = $7
           RETURNING incident_id
         )
         INSERT INTO outbox (incident_id, type, installation_id)
         SELECT e.incident_id, 'initial', $3
         FROM evidence e JOIN active a ON a.id = e.incident_id
         WHERE NOT a.alert_suppressed
         ON CONFLICT (incident_id, type) DO NOTHING`,
        [
          job.project_id,
          loopback,
          installationId,
          job.source,
          job.event_id,
          job.alerts_paused,
          path,
        ],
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

export class LocalDeliveryError extends Error {}

export async function deliverOne(
  db: Pool,
  installationId: string,
  transport: number | BrevoTransport,
  copyOrigin?: string,
): Promise<boolean> {
  const remote = typeof transport !== "number" ? transport : null;
  if (remote && !copyOrigin) throw Error("Origem obrigatória");
  if (
    typeof transport === "number" &&
    (!Number.isInteger(transport) || transport < 1 || transport > 65535)
  )
    throw new RangeError("Invalid SMTP port");

  // Commit the claim before SMTP. An unfinished attempt needs reconciliation.
  const {
    rows: [alert],
  } = await db.query<{
    token: string;
    incident_id: string;
    project: string;
    original_origin: string;
    hostname: string;
    observed: Date | null;
  }>(
    `WITH claimed AS (UPDATE outbox SET attempted_at = statement_timestamp()
     WHERE id = (
       SELECT q.id FROM outbox q
       JOIN incidents i ON i.id = q.incident_id
       JOIN projects p ON p.id = i.project_id
       WHERE q.installation_id = $1 AND q.type = 'initial'
         AND q.attempted_at IS NULL AND q.sent_at IS NULL AND ${deliveryScope}
         AND NOT p.alerts_paused AND NOT p.archived
       ORDER BY q.created_at, q.id
       LIMIT 1 FOR UPDATE OF q SKIP LOCKED FOR SHARE OF p
     )
     RETURNING id, incident_id,attempted_at), reserved AS (
     INSERT INTO notification_attempts(outbox_id,recipient,attempted_at)
     SELECT id,$3,attempted_at FROM claimed RETURNING outbox_id,token)
     SELECT r.token,c.incident_id, p.name AS project, p.original_origin, i.hostname,
       (SELECT min(CASE WHEN pg_input_is_valid(o.payload->>'observedAt','timestamptz')
              THEN (o.payload->>'observedAt')::timestamptz END)
          FROM incident_evidence e JOIN observations o USING(installation_id, source, event_id)
         WHERE e.incident_id=i.id AND e.installation_id=$1
           AND ($2::text IS NULL OR o.payload->>'origin'=$2)) AS observed
     FROM claimed c JOIN reserved r ON r.outbox_id=c.id JOIN incidents i ON i.id=c.incident_id
     JOIN projects p ON p.id=i.project_id`,
    [installationId, copyOrigin ?? null, remote ? "brevo" : recipient],
  );
  if (!alert) return false;

  const message = {
    messageId: `<${alert.token}@${remote?.domain ?? "example.test"}>`,
    subject: remote
      ? "AntiClone • Incidente detectado"
      : "AntiClone • Cópia confirmada no laboratório",
    text: initialMessage({
      external: !!remote,
      project: alert.project,
      originalOrigin: alert.original_origin,
      hostname: alert.hostname,
      incidentId: alert.incident_id,
      observedAt:
        alert.observed instanceof Date &&
        Number.isFinite(alert.observed.getTime())
          ? alert.observed
          : null,
    }),
  };
  let result;
  try {
    result =
      typeof transport === "number"
        ? await sendLocal(transport, message)
        : await transport.send(message);
  } catch (error) {
    await finishAttempt(
      db,
      installationId,
      alert.token,
      classifySmtpFailure(error),
    );
    throw new LocalDeliveryError("Falha no transporte SMTP");
  }
  if (
    !/^2\d{2}(?: |$)/.test(result.response) ||
    result.accepted.length !== 1 ||
    result.accepted[0] !== (remote?.to ?? recipient)
  ) {
    await finishAttempt(db, installationId, alert.token, {
      kind: "uncertain",
      reason: "unknown",
    });
    throw new LocalDeliveryError("Aceite SMTP sem confirmação");
  }
  await finishAttempt(db, installationId, alert.token, null);
  return true;
}
