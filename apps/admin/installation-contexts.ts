import type { Pool } from "pg";
import type { Observation } from "../../packages/contracts/index.js";
import { validId } from "./origin-access.js";

export type ContextSummary = {
  source: Observation["source"];
  context: Observation["context"];
  originState: "absent" | "null" | "empty" | "present";
  count: number;
  lastReceivedAt: string;
};

export async function listInstallationContexts(
  db: Pool,
  projectId: string,
  installationId: string,
): Promise<ContextSummary[] | null> {
  if (!validId(projectId) || !validId(installationId)) return null;
  type Row = Omit<ContextSummary, "lastReceivedAt"> & { lastReceivedAt: Date };
  const { rows } = await db.query<Row | { source: null }>(
    `
    SELECT o.source,
      CASE WHEN o.payload->>'context' IN ('http','https','file','srcdoc')
        THEN o.payload->>'context' ELSE 'unknown' END AS context,
      CASE WHEN NOT (o.payload ? 'origin') THEN 'absent'
           WHEN o.payload->'origin' = 'null'::jsonb THEN 'null'
           WHEN o.payload->>'origin' = '' THEN 'empty'
           ELSE 'present' END AS "originState",
      count(o.source)::int AS count, max(o.received_at) AS "lastReceivedAt"
    FROM public.installations i
    LEFT JOIN public.observations o ON o.installation_id=i.id
    WHERE i.project_id=$1 AND i.id=$2
    GROUP BY 1,2,3 ORDER BY 1,2,3`,
    [projectId, installationId],
  );
  if (!rows.length) return null;
  return rows.flatMap((row) =>
    row.source === null
      ? []
      : [{ ...row, lastReceivedAt: row.lastReceivedAt.toISOString() }],
  );
}
