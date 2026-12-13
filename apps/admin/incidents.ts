import type { Pool } from "pg";

export type Incident = {
  id: string;
  hostname: string;
  openedAt: string;
  closedAt: string | null;
  delivery:
    | "Sem alerta"
    | "Pausado na abertura"
    | "Fila pausada"
    | "Na fila"
    | "Sem confirmação"
    | "Entregue localmente";
  runtime: number;
  legacy: number;
};

type Evidence = {
  source: "runtime" | "legacy";
  artifactVersion: string | null;
  origin: string | null;
  pagePath: "/" | "/vendas" | null;
  catalogPage: { id: string; served: boolean } | null;
  observedAt: string | null;
  receivedAt: string;
};

export type IncidentDetails = Incident & { evidence: Evidence[] };

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const summary = `
  SELECT i.id, i.hostname,
         to_char(i.opened_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "openedAt",
         to_char(i.closed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "closedAt",
         CASE WHEN i.alert_suppressed THEN 'Pausado na abertura' WHEN a.id IS NULL THEN 'Sem alerta'
              WHEN a.sent_at IS NOT NULL THEN 'Entregue localmente'
              WHEN a.attempted_at IS NOT NULL THEN 'Sem confirmação'
              WHEN p.alerts_paused OR p.archived THEN 'Fila pausada' ELSE 'Na fila' END AS delivery,
         totals.runtime, totals.legacy
  FROM public.incidents i
  LEFT JOIN public.outbox a ON a.incident_id=i.id AND a.type='initial'
  CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE source='runtime') AS runtime,
           count(*) FILTER (WHERE source='legacy') AS legacy
    FROM public.incident_evidence
    WHERE project_id=i.project_id AND incident_id=i.id
  ) totals
  WHERE i.project_id=p.id`;

export async function listIncidents(
  db: Pool,
  projectId: string,
): Promise<Incident[] | null> {
  if (typeof projectId !== "string" || !uuid.test(projectId)) return null;
  const { rows } = await db.query<{ incidents: Incident[] }>(
    `SELECT ARRAY(
       SELECT row_to_json(s) FROM (
         ${summary} ORDER BY i.opened_at DESC, i.id DESC LIMIT 50
       ) s
     ) AS incidents FROM public.projects p WHERE p.id=$1`,
    [projectId],
  );
  return rows[0]?.incidents ?? null;
}

export async function incidentDetails(
  db: Pool,
  projectId: string,
  incidentId: string,
): Promise<IncidentDetails | null> {
  if (
    ![projectId, incidentId].every(
      (id) => typeof id === "string" && uuid.test(id),
    )
  )
    return null;

  const { rows } = await db.query<{
    incident: Incident;
    evidence: Evidence[];
  }>(
    `SELECT row_to_json(s) AS incident, ARRAY(
       SELECT json_build_object(
         'source', e.source,
         'artifactVersion', o.payload->>'artifactVersion',
         'origin', CASE WHEN o.payload->>'context'='http'
                          AND o.payload->>'origin' <> p.original_origin
                          AND s.hostname='127.0.0.1'
                        THEN o.payload->>'origin' END,
         'pagePath', CASE WHEN o.payload->>'artifactVersion'='1.1.0' AND o.payload->>'pagePath' IN ('/','/vendas') THEN o.payload->>'pagePath' END,
         'catalogPage', CASE WHEN page.id IS NOT NULL THEN
           json_build_object('id', page.id, 'served', page.first_served_at IS NOT NULL)
         END,
         'observedAt', o.payload->>'observedAt',
         'receivedAt', to_char(o.received_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
       )
       FROM public.incident_evidence e
       JOIN public.observations o USING (installation_id, source, event_id)
       LEFT JOIN public.pages page
         ON page.project_id=e.project_id AND page.path=(o.payload->>'pagePath')
       WHERE e.project_id=p.id AND e.incident_id=s.id
       ORDER BY o.received_at DESC, e.installation_id, e.source, e.event_id
       LIMIT 50
     ) AS evidence
     FROM public.projects p
     CROSS JOIN LATERAL (${summary} AND i.id=$2) s
     WHERE p.id=$1`,
    [projectId, incidentId],
  );
  const row = rows[0];
  if (!row) return null;
  for (const item of row.evidence) {
    const url = item.origin && URL.parse(item.origin);
    if (
      !url ||
      url.origin !== item.origin ||
      url.protocol !== "http:" ||
      url.hostname !== "127.0.0.1" ||
      Number(url.port) <= 0
    )
      item.origin = null;
    if (!item.origin) item.pagePath = null;
    if (!item.pagePath) item.catalogPage = null;
  }
  return { ...row.incident, evidence: row.evidence };
}
