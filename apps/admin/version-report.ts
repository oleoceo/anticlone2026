import { displayVersion } from "../../packages/contracts/index.js";
import type { Pool } from "pg";
import { version } from "../lab/endpoints.js";
import type { Distribution, Route } from "./distribution.js";
import { labOrigin, validId } from "./origin-access.js";

export type VersionReading = {
  expected: string;
  received: string | null;
  receivedAt: string | null;
  state: "match" | "different" | "unknown";
};

export type VersionReport = {
  revision: string;
  runtime: VersionReading;
  legacy: VersionReading;
};

type Row = Distribution & {
  original_origin: string;
  source: "runtime" | "legacy" | null;
  artifact: string | null;
  received_at: Date | null;
};

function reading(route: Route, row?: Row): VersionReading {
  const expected = route === "alias" ? version : route;
  const received = displayVersion(row?.artifact);
  return {
    expected,
    received,
    receivedAt: row?.received_at?.toISOString() ?? null,
    state:
      received === null
        ? "unknown"
        : received === expected
          ? "match"
          : "different",
  };
}

export async function versionReport(
  db: Pool,
  projectId: string,
  installationId: string,
): Promise<VersionReport | null> {
  if (!validId(projectId) || !validId(installationId)) return null;
  const { rows } = await db.query<Row>(
    `SELECT DISTINCT ON (o.source)
       p.original_origin, i.distribution_revision AS revision,
       i.bootstrap_route AS bootstrap, i.legacy_route AS legacy,
       o.source, o.received_at, o.payload->>'artifactVersion' AS artifact
     FROM public.installations i
     JOIN public.projects p ON p.id = i.project_id
     LEFT JOIN public.observations o ON o.installation_id = i.id
     WHERE i.project_id = $1 AND i.id = $2
     ORDER BY o.source, o.received_at DESC, o.event_id DESC`,
    [projectId, installationId],
  );
  const row = rows[0];
  if (!row || !labOrigin(row.original_origin)) return null;
  return {
    revision: row.revision,
    runtime: reading(
      row.bootstrap,
      rows.find((r) => r.source === "runtime"),
    ),
    legacy: reading(
      row.legacy,
      rows.find((r) => r.source === "legacy"),
    ),
  };
}
