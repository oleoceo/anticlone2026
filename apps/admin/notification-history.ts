import type { Pool } from "pg";
import { alertFields, type Alert } from "./alerts.js";
import { validCursor } from "./incident-center.js";
import { validId } from "./origin-access.js";

export type NotificationItem = Alert & {
  projectId: string;
  projectName: string;
  archived: boolean;
  recipient: string | null;
};
const states = [
  "queued",
  "paused",
  "uncertain",
  "rejected",
  "accepted",
] as const;
type Status = (typeof states)[number];
type Filters = { project?: string; status?: Status; cursor?: string };
export type NotificationPage = {
  items: NotificationItem[];
  nextCursor: string | null;
  totals: Record<Status, number>;
};

export function validNotificationQuery(
  query: Record<string, unknown>,
): query is Filters {
  return Object.entries(query).every(
    ([key, value]) =>
      typeof value === "string" &&
      ((key === "project" && validId(value)) ||
        (key === "status" && states.some((state) => state === value)) ||
        (key === "cursor" && validCursor(value))),
  );
}

export async function listNotifications(
  db: Pool,
  filters: Filters,
): Promise<NotificationPage> {
  const [stamp, id] = filters.cursor?.split("|") ?? [];
  const {
    rows: [page],
  } = await db.query<NotificationPage>(
    `
 WITH scope AS (
 SELECT a.id,a.created_at,
 CASE WHEN a.sent_at IS NOT NULL THEN 'accepted'
      WHEN t.state='rejected' THEN 'rejected'
      WHEN a.attempted_at IS NOT NULL THEN 'uncertain'
      WHEN p.alerts_paused OR p.archived THEN 'paused'
      ELSE 'queued' END AS status
 FROM public.outbox a JOIN public.incidents i ON i.id=a.incident_id
 JOIN public.projects p ON p.id=i.project_id
 LEFT JOIN public.notification_attempts t ON t.outbox_id=a.id
 WHERE a.type='initial' AND ($1::uuid IS NULL OR p.id=$1)
 ), batch AS (
 SELECT id,created_at FROM scope
 WHERE ($2::text IS NULL OR status=$2)
 AND ($3::timestamptz IS NULL OR (created_at,id)<($3,$4::uuid))
 ORDER BY created_at DESC,id DESC LIMIT 51
 )
 SELECT ARRAY(SELECT row_to_json(entry) FROM (
 SELECT ${alertFields},p.id AS "projectId",p.name AS "projectName",p.archived,t.recipient
 FROM batch b JOIN public.outbox a ON a.id=b.id
 JOIN public.incidents i ON i.id=a.incident_id JOIN public.projects p ON p.id=i.project_id
 LEFT JOIN public.notification_attempts t ON t.outbox_id=a.id
 ORDER BY b.created_at DESC,b.id DESC LIMIT 50
 ) entry) AS items,
 CASE WHEN (SELECT count(*) FROM batch)>50 THEN
 (SELECT to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')||'|'||id
 FROM batch ORDER BY created_at DESC,id DESC OFFSET 49 LIMIT 1) END AS "nextCursor",
 json_build_object(${states.map((state) => `'${state}',count(*) FILTER(WHERE status='${state}')`).join(",")}) AS totals
 FROM scope`,
    [filters.project, filters.status, stamp, id],
  );
  return page;
}
