import type { Pool } from "pg";

export type Summary = {
  runtime: number;
  legacy: number;
  incidents: number;
  delivered: number;
};

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function canonicalUtc(value: string): boolean {
  if (
    typeof value !== "string" ||
    value.length !== 24 ||
    value.startsWith("0000")
  )
    return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

export async function projectSummary(
  db: Pool,
  projectId: string,
  from: string,
  to: string,
): Promise<Summary | null> {
  if (
    typeof projectId !== "string" ||
    !uuid.test(projectId) ||
    !canonicalUtc(from) ||
    !canonicalUtc(to) ||
    from >= to
  )
    return null;

  const result = await db.query<Summary>(
    `SELECT events.runtime, events.legacy,
            (SELECT count(*)::float8 FROM incidents c
             WHERE c.project_id = p.id
               AND c.opened_at >= $2 AND c.opened_at < $3) AS incidents,
            (SELECT count(*)::float8 FROM outbox b
             JOIN incidents c ON c.id = b.incident_id
             WHERE c.project_id = p.id AND b.type = 'initial'
               AND b.sent_at >= $2 AND b.sent_at < $3) AS delivered
     FROM projects p
     CROSS JOIN LATERAL (
       SELECT (count(*) FILTER (WHERE o.source = 'runtime'))::float8 AS runtime,
              (count(*) FILTER (WHERE o.source = 'legacy'))::float8 AS legacy
       FROM installations i
       JOIN observations o ON o.installation_id = i.id
       WHERE i.project_id = p.id
         AND o.received_at >= $2 AND o.received_at < $3
     ) events
     WHERE p.id = $1`,
    [projectId, from, to],
  );
  return result.rows[0] ?? null;
}
