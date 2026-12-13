import type { Pool } from "pg";
import type { SmtpFailure } from "../lab/smtp-failure.js";

export async function recordReceipt(
  db: Pool,
  installationId: string,
  token: string,
) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(token))
    return false;
  const result = await db.query(
    `UPDATE notification_attempts t SET receipt_at=statement_timestamp()
 FROM outbox a WHERE a.id=t.outbox_id AND a.type='initial' AND a.installation_id=$1
 AND a.attempted_at IS NOT NULL AND t.token=$2 AND t.receipt_at IS NULL AND t.state IN ('pending','uncertain')`,
    [installationId, token],
  );
  return result.rowCount === 1;
}

export async function reconcileReceipts(db: Pool) {
  await db.query(`WITH confirmed AS (
 UPDATE notification_attempts t SET state='accepted',via=coalesce(t.via,'receipt'),reason=NULL
 FROM outbox a WHERE a.id=t.outbox_id AND a.type='initial' AND a.attempted_at IS NOT NULL
 AND a.sent_at IS NULL AND t.receipt_at IS NOT NULL AND t.state <> 'rejected'
 RETURNING t.outbox_id,t.receipt_at)
 UPDATE outbox a SET sent_at=c.receipt_at FROM confirmed c WHERE a.id=c.outbox_id AND a.sent_at IS NULL`);
}

export async function finishAttempt(
  db: Pool,
  installation: string,
  token: string,
  failure: SmtpFailure | null,
) {
  const rejected = failure?.kind === "rejected" ? failure : null;
  await db.query(
    `WITH finished AS (
 UPDATE notification_attempts t SET state=$3,via=$4,stage=$5,smtp_code=$6,reason=$7
 FROM outbox a WHERE a.id=t.outbox_id AND a.type='initial' AND a.installation_id=$1
 AND (t.receipt_at IS NULL OR $3='accepted') AND t.token=$2 AND t.state='pending' AND a.sent_at IS NULL
 RETURNING t.outbox_id,t.state)
 UPDATE outbox a SET sent_at=statement_timestamp() FROM finished f WHERE f.state='accepted'
 AND a.id=f.outbox_id AND a.sent_at IS NULL`,
    [
      installation,
      token,
      failure?.kind ?? "accepted",
      failure ? null : "smtp",
      rejected?.stage,
      rejected?.smtpCode,
      failure?.kind === "uncertain" ? failure.reason : null,
    ],
  );
}
