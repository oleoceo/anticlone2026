import type { Pool } from "pg";

type Snapshot = {
  checkedAt: Date;
  oldestQueuedAt: Date | null;
  lastAttemptAt: Date | null;
  lastAcceptedAt: Date | null;
  oldestPendingJobAt: Date | null;
  pendingReconciliation: number;
  unfinishedAttempts: number;
  temporaryRejected: number;
  permanentRejected: number;
  pendingJobsReady: number;
  expiredLeases: number;
  quarantinedJobs: number;
};

export type QueueHealth = {
  [K in keyof Snapshot]: Snapshot[K] extends number
    ? number
    : Snapshot[K] extends Date
      ? string
      : string | null;
};

export async function getQueueHealth(db: Pool): Promise<QueueHealth> {
  const {
    rows: [row],
  } = await db.query<Snapshot>(`
    WITH alerts AS (
      SELECT min(a.created_at) FILTER (WHERE a.installation_id IS NOT NULL AND a.attempted_at IS NULL AND a.sent_at IS NULL
               AND NOT p.alerts_paused AND NOT p.archived) AS "oldestQueuedAt",
             max(a.attempted_at) AS "lastAttemptAt", max(a.sent_at) AS "lastAcceptedAt",
             count(*) FILTER (WHERE t.receipt_at IS NOT NULL AND a.sent_at IS NULL
               AND a.attempted_at IS NOT NULL AND t.state <> 'rejected')::int AS "pendingReconciliation",
             count(*) FILTER (WHERE t.state='pending' AND t.receipt_at IS NULL
               AND a.sent_at IS NULL)::int AS "unfinishedAttempts",
             count(*) FILTER (WHERE t.smtp_code BETWEEN 400 AND 499)::int AS "temporaryRejected",
             count(*) FILTER (WHERE t.smtp_code BETWEEN 500 AND 599)::int AS "permanentRejected"
      FROM public.outbox a JOIN public.incidents i ON i.id=a.incident_id
      JOIN public.projects p ON p.id=i.project_id
      LEFT JOIN public.notification_attempts t ON t.outbox_id=a.id
      WHERE a.type='initial'
    ), processing AS (
      SELECT count(*) FILTER (WHERE status='pending' AND available_at <= statement_timestamp())::int AS "pendingJobsReady",
             min(available_at) FILTER (WHERE status='pending' AND available_at <= statement_timestamp()) AS "oldestPendingJobAt",
             count(*) FILTER (WHERE status='leased' AND lease_until < statement_timestamp())::int AS "expiredLeases",
             count(*) FILTER (WHERE status='quarantined')::int AS "quarantinedJobs"
      FROM public.jobs WHERE status <> 'done'
    )
    SELECT statement_timestamp() AS "checkedAt", alerts.*, processing.* FROM alerts CROSS JOIN processing`);
  return {
    ...row,
    checkedAt: row.checkedAt.toISOString(),
    oldestQueuedAt: row.oldestQueuedAt?.toISOString() ?? null,
    lastAttemptAt: row.lastAttemptAt?.toISOString() ?? null,
    lastAcceptedAt: row.lastAcceptedAt?.toISOString() ?? null,
    oldestPendingJobAt: row.oldestPendingJobAt?.toISOString() ?? null,
  };
}
