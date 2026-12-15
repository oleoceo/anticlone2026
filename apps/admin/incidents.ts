import {
  linkedSessionMetrics,
  type SessionMetrics,
} from "../../packages/analytics/session-metrics.js";
import { parseOverviewPeriod } from "./overview-period.js";
import { displayVersion } from "../../packages/contracts/index.js";
import type { Pool } from "pg";

export type Incident = {
  id: string;
  hostname: string;
  openedAt: string;
  closedAt: string | null;
  firstReceivedAt: string | null;
  lastReceivedAt: string | null;
  delivery:
    | "Sem alerta"
    | "Pausado na abertura"
    | "Fila pausada"
    | "Na fila"
    | "Rejeição temporária"
    | "Rejeição permanente"
    | "Sem confirmação"
    | "Aceito pela Brevo"
    | "Entregue localmente";
  runtime: number;
  legacy: number;
};

type Evidence = {
  installationId: string;
  source: "runtime" | "legacy";
  artifactVersion: string | null;
  origin: string | null;
  pagePath: "/" | "/vendas" | null;
  catalogPage: { id: string; archived: boolean; served: boolean } | null;
  atProcessing: {
    checkedAt: string;
    page: { id: string; archived: boolean; served: boolean } | null;
  } | null;
  observedAt: string | null;
  receivedAt: string;
};

export type TimelineEvent = {
  kind:
    | "opened"
    | "firstReceived"
    | "lastReceived"
    | "queued"
    | "attempted"
    | "sent"
    | "closed";
  at: string;
};
type AlertTimes = {
  queued: Date | null;
  attempted: Date | null;
  sent: Date | null;
};
function buildTimeline(
  { openedAt, closedAt, firstReceivedAt, lastReceivedAt }: Incident,
  alert: AlertTimes,
) {
  // Ordenação estável preserva a prioridade dos marcos com o mesmo milissegundo.
  const events: TimelineEvent[] = [];
  function add(kind: TimelineEvent["kind"], at?: string | null) {
    if (at) events.push({ kind, at });
  }
  add("closed", closedAt);
  add("sent", alert.sent?.toISOString());
  add("attempted", alert.attempted?.toISOString());
  add("queued", alert.queued?.toISOString());
  if (lastReceivedAt !== firstReceivedAt) add("lastReceived", lastReceivedAt);
  add("firstReceived", firstReceivedAt);
  add("opened", openedAt);
  return events.sort((a, b) => b.at.localeCompare(a.at));
}
export type IncidentDetails = Incident & {
  sessionMetrics: SessionMetrics;
  timeline: TimelineEvent[];
  evidence: Evidence[];
  nextEvidenceCursor: string | null;
  routes: { pagePath: Evidence["pagePath"]; runtime: number; legacy: number }[];
};

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const incidentSessionLink = `LEFT JOIN public.active_session_links l
           ON l.project_id=e.project_id AND l.installation_id=e.installation_id
          AND l.origin=o.payload->>'origin' AND l.session_hash=o.session_hash
          AND l.expires_at>statement_timestamp()`;

export const incidentSummary = `
  SELECT i.id, i.hostname,
         to_char(i.opened_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "openedAt",
         to_char(i.closed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "closedAt",
         CASE WHEN i.alert_suppressed THEN 'Pausado na abertura' WHEN a.id IS NULL THEN 'Sem alerta'
              WHEN a.sent_at IS NOT NULL AND t.recipient='brevo' THEN 'Aceito pela Brevo' WHEN a.sent_at IS NOT NULL THEN 'Entregue localmente'
              WHEN t.smtp_code BETWEEN 400 AND 499 THEN 'Rejeição temporária'
              WHEN t.smtp_code BETWEEN 500 AND 599 THEN 'Rejeição permanente'
              WHEN a.attempted_at IS NOT NULL THEN 'Sem confirmação'
              WHEN p.alerts_paused OR p.archived THEN 'Fila pausada' ELSE 'Na fila' END AS delivery,
         totals.runtime, totals.legacy,
         to_char(totals.first_received AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "firstReceivedAt",
         to_char(totals.last_received AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "lastReceivedAt"
  FROM public.incidents i
  LEFT JOIN public.outbox a ON a.incident_id=i.id AND a.type='initial'
  LEFT JOIN public.notification_attempts t ON t.outbox_id=a.id
  CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE source='runtime') AS runtime,
           count(*) FILTER (WHERE source='legacy') AS legacy,
           min(o.received_at) AS first_received, max(o.received_at) AS last_received
    FROM public.incident_evidence e
    JOIN public.observations o USING (installation_id, source, event_id)
    WHERE e.project_id=i.project_id AND e.incident_id=i.id
  ) totals
  WHERE i.project_id=p.id`;

export const incidentConditions = `AND ($2::text IS NULL OR (i.closed_at IS NULL)=($2='active'))
         AND ($3::text IS NULL OR lower(rtrim(i.hostname, '.') COLLATE "C")=$3)
         AND ($4::date IS NULL OR i.opened_at>=($4::date::timestamp AT TIME ZONE 'UTC'))
         AND ($5::date IS NULL OR i.opened_at<(($5::date+1)::timestamp AT TIME ZONE 'UTC'))
         AND ($6::text IS NULL OR EXISTS (
           SELECT FROM public.incident_evidence e
           JOIN public.observations o USING (installation_id,source,event_id)
           JOIN public.execution_attempts a ON a.project_id=e.project_id
             AND a.installation_id=e.installation_id AND a.session_hash=o.session_hash
             AND a.origin=o.payload->>'origin' AND a.path=o.payload->>'pagePath'
             AND (e.page_id IS NULL OR e.page_id=a.page_id)
           JOIN public.active_session_links l ON l.project_id=a.project_id
             AND l.installation_id=a.installation_id AND l.origin=a.origin AND l.session_hash=a.session_hash
           WHERE e.project_id=i.project_id AND e.incident_id=i.id AND i.hostname='127.0.0.1'
             AND o.payload->>'context'='http' AND a.category=$6
             AND o.received_at<=a.evaluated_at AND a.evaluated_at>=i.opened_at
             AND (i.closed_at IS NULL OR a.evaluated_at<i.closed_at)
             AND a.evaluated_at<=statement_timestamp()
             AND least(a.expires_at,l.expires_at)>statement_timestamp()
         ))`;

export type IncidentFilters = {
  traffic?: import("../../packages/analytics/traffic.js").TrafficAttribution["category"];
  status?: "active" | "closed";
  domain?: string;
  from?: string;
  to?: string;
};
export async function listIncidents(
  db: Pool,
  projectId: string,
  filters: IncidentFilters = {},
): Promise<Incident[] | null> {
  if (typeof projectId !== "string" || !uuid.test(projectId)) return null;
  const { rows } = await db.query<{ incidents: Incident[] }>(
    `SELECT ARRAY(
       SELECT row_to_json(s) FROM (
         ${incidentSummary}
         ${incidentConditions}
         ORDER BY i.opened_at DESC, i.id DESC LIMIT 50
       ) s
     ) AS incidents FROM public.projects p WHERE p.id=$1`,
    [
      projectId,
      filters.status ?? null,
      filters.domain ?? null,
      filters.from ?? null,
      filters.to ?? null,
      filters.traffic ?? null,
    ],
  );
  return rows[0]?.incidents ?? null;
}

export function parseEvidenceCursor(
  value: unknown,
  projectId: string,
  incidentId: string,
) {
  if (typeof value !== "string" || !value || value.length > 256) return null;
  const raw = Buffer.from(value, "base64url").toString("utf8");
  if (Buffer.from(raw).toString("base64url") !== value) return null;
  const parts = raw.split("|");
  const [project, incident, stamp, installation, source, event] = parts;
  if (
    parts.length !== 6 ||
    project !== projectId.toLowerCase() ||
    incident !== incidentId.toLowerCase() ||
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{6}Z$/.test(
      stamp,
    ) ||
    !uuid.test(installation) ||
    (source !== "runtime" && source !== "legacy") ||
    !uuid.test(event)
  )
    return null;
  const day = stamp.slice(0, 10);
  if (!parseOverviewPeriod({ from: day, to: day })) return null;
  return [stamp, installation, source, event];
}

export async function incidentDetails(
  db: Pool,
  projectId: string,
  incidentId: string,
  cursor?: string,
): Promise<IncidentDetails | null> {
  if (
    ![projectId, incidentId].every(
      (id) => typeof id === "string" && uuid.test(id),
    )
  )
    return null;

  const position =
    cursor === undefined
      ? [null, null, null, null]
      : parseEvidenceCursor(cursor, projectId, incidentId);
  if (!position) return null;

  const { rows } = await db.query<
    AlertTimes & {
      incident: Incident;
      linked: number;
      unlinked: number;
      evidence: Evidence[];
      position: string | null;
      routes: IncidentDetails["routes"];
    }
  >(
    `SELECT row_to_json(s) AS incident, details.*, initial.created_at AS queued, initial.attempted_at AS attempted, initial.sent_at AS sent
     FROM public.projects p
     CROSS JOIN LATERAL (${incidentSummary} AND i.id=$2) s
     LEFT JOIN public.outbox initial ON initial.incident_id=s.id AND initial.type='initial'
     CROSS JOIN LATERAL (
       WITH validated AS (
         SELECT l.session_hash, l.origin AS linked_origin,
                e.installation_id, e.source, e.event_id, o.received_at,e.page_checked_at,e.page_id,e.page_archived,e.page_served,
                o.payload->>'artifactVersion' AS version,
                o.payload->>'observedAt' AS observed_at,
                o.payload->>'pagePath' AS path,
                CASE WHEN o.payload->>'context'='http'
                       AND s.hostname='127.0.0.1'
                       AND o.payload->>'origin' <> p.original_origin
                       AND substring(o.payload->>'origin' FROM
                         '^http://127[.]0[.]0[.]1:([1-9][0-9]{0,4})$')::int BETWEEN 1 AND 65535
                       AND o.payload->>'origin' <> 'http://127.0.0.1:80'
                     THEN o.payload->>'origin' END AS origin
         FROM public.incident_evidence e
         JOIN public.observations o USING (installation_id, source, event_id)
         ${incidentSessionLink}
         WHERE e.project_id=p.id AND e.incident_id=s.id
       ), classified AS (
         SELECT validated.*,
                CASE WHEN origin IS NOT NULL AND version='1.1.0'
                       AND path IN ('/','/vendas') THEN path END AS page_path
         FROM validated
       ), batch AS (
         SELECT * FROM classified
         WHERE $3::timestamptz IS NULL OR received_at < $3
            OR (received_at = $3 AND (installation_id,source,event_id) > ($4::uuid,$5::text,$6::uuid))
         ORDER BY received_at DESC, installation_id, source, event_id
         LIMIT 51
       )
       SELECT (SELECT count(DISTINCT (installation_id,linked_origin,session_hash))::float8
               FROM validated WHERE session_hash IS NOT NULL) AS linked,
              (SELECT count(*)::float8 FROM validated WHERE session_hash IS NULL) AS unlinked,
              ARRAY(
         SELECT json_build_object(
           'pagePath', page_path,
           'runtime', count(*) FILTER (WHERE source='runtime'),
           'legacy', count(*) FILTER (WHERE source='legacy')
         )
         FROM classified
         GROUP BY page_path
         ORDER BY CASE page_path WHEN '/' THEN 1 WHEN '/vendas' THEN 2 ELSE 3 END
       ) AS routes, ARRAY(
         SELECT json_build_object(
           'installationId', e.installation_id,
           'source', e.source,
           'artifactVersion', e.version,
           'origin', e.origin,
           'pagePath', e.page_path,
           'atProcessing', CASE WHEN e.page_path IS NOT NULL AND e.page_checked_at IS NOT NULL THEN
             json_build_object('checkedAt', to_char(e.page_checked_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
               'page',CASE WHEN e.page_id IS NOT NULL THEN
                 json_build_object('id',e.page_id,'archived',e.page_archived,'served',e.page_served)
               END)
           END,
           'catalogPage', CASE WHEN page.id IS NOT NULL THEN
             json_build_object('id', page.id, 'archived',page.archived, 'served', page.first_served_at IS NOT NULL)
           END,
           'observedAt', e.observed_at,
           'receivedAt', to_char(e.received_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
         )
         FROM batch e
         LEFT JOIN public.pages page ON page.project_id=p.id AND page.path=e.page_path
         ORDER BY e.received_at DESC, e.installation_id, e.source, e.event_id
         LIMIT 50
       ) AS evidence,
       CASE WHEN (SELECT count(*) FROM batch) > 50 THEN (
         SELECT concat_ws('|',p.id,s.id,
           to_char(received_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
           installation_id,source,event_id)
         FROM batch
         ORDER BY received_at DESC, installation_id, source, event_id
         OFFSET 49 LIMIT 1
       ) END AS position
     ) details
     WHERE p.id=$1`,
    [projectId, incidentId, ...position],
  );
  const row = rows[0];
  for (const evidence of row?.evidence ?? [])
    evidence.artifactVersion = displayVersion(evidence.artifactVersion);
  return row
    ? {
        ...row.incident,
        sessionMetrics: linkedSessionMetrics(row.unlinked, row.linked),
        timeline: buildTimeline(row.incident, row),
        routes: row.routes,
        evidence: row.evidence,
        nextEvidenceCursor: row.position
          ? Buffer.from(row.position).toString("base64url")
          : null,
      }
    : null;
}
