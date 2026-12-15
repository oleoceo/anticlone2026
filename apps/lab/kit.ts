import { visitBlock } from "../../packages/lab/visit-module.js";
import { eventEndpoint } from "../../packages/contracts/events.js";
import type { Pool } from "pg";
import type { Distribution } from "../admin/distribution.js";
import type { EndpointSelection } from "../admin/endpoint-selection.js";

export type InstallationKit = {
  projectId: string;
  installationId: string;
  distributionRevision: string;
  endpointRevision: string;
  mode: EndpointSelection["mode"];
  targets: Record<
    "bootstrap" | "legacy",
    { selection: EndpointSelection["runtime"]; url: string }
  >;
  compact: Record<"bootstrap" | "legacy", string>;
  releases: Record<"bootstrap" | "legacy", string>;
  bootstrap: string;
  legacy: string;
};

export function modulePath(part: string, route?: string) {
  return route === "1.0.0" || route === "1.1.0"
    ? `/assets/${part}/v${route}.js`
    : `/${part}.js`;
}

type Snapshot = Pick<Distribution, "bootstrap"> &
  Pick<EndpointSelection, "mode" | "runtime"> & {
    legacyRoute: Distribution["legacy"];
    legacyTarget: EndpointSelection["legacy"];
    distributionRevision: string;
    endpointRevision: string;
  };

export function createKitReader(
  db: Pool,
  projectId: string,
  installationId: string,
  origins: readonly string[],
  endpoint: string,
  alternateEndpoint: string,
) {
  const allowed = [...origins];
  let reading = false;
  return async (
    project: string,
    installation: string,
  ): Promise<InstallationKit | null> => {
    if (project !== projectId || installation !== installationId) return null;
    // Never fall back to the last configuration served by the automatic pages.
    // At most one outstanding SQL read, even if the HTTP deadline has elapsed.
    if (reading) throw new Error("Consulta de kit em curso");
    reading = true;
    const query = db
      .query<Snapshot>(
        `
      SELECT i.bootstrap_route AS bootstrap, i.legacy_route AS "legacyRoute",
        i.endpoint_mode AS mode, i.runtime_endpoint AS runtime, i.legacy_endpoint AS "legacyTarget",
        i.distribution_revision AS "distributionRevision", i.endpoint_revision AS "endpointRevision"
      FROM public.installations i JOIN public.projects p ON p.id=i.project_id
      WHERE i.project_id=$1 AND i.id=$2 AND p.original_origin=$3 AND NOT p.archived`,
        [projectId, installationId, allowed[0]],
      )
      .finally(() => {
        reading = false;
      });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Kit indisponível")), 500);
    });
    try {
      const {
        rows: [row],
      } = await Promise.race([query, timeout]);
      if (!row) return null;
      const resolve = (
        selection: EndpointSelection["runtime"],
        release: string,
      ) => ({
        selection,
        url: eventEndpoint(
          selection === "alternate" ? alternateEndpoint : endpoint,
          release,
        ),
      });
      const targets = {
        bootstrap: resolve(row.runtime, row.bootstrap),
        legacy: resolve(row.legacyTarget, row.legacyRoute),
      };
      function block(part: "bootstrap" | "legacy", route: string) {
        const args = JSON.stringify([
          installationId,
          targets[part].url,
          allowed,
          true,
        ]);
        return `<script type="module">import {${part}} from '${modulePath(part, route)}';${part}(...${args});</script>`;
      }
      return {
        projectId,
        installationId,
        distributionRevision: row.distributionRevision,
        endpointRevision: row.endpointRevision,
        mode: row.mode,
        targets,
        releases: { bootstrap: row.bootstrap, legacy: row.legacyRoute },
        compact: {
          bootstrap: await visitBlock(
            installationId,
            "bootstrap",
            row.bootstrap,
            row.runtime,
            targets.bootstrap.url,
          ),
          legacy: await visitBlock(
            installationId,
            "legacy",
            row.legacyRoute,
            row.legacyTarget,
            targets.legacy.url,
          ),
        },
        bootstrap: block("bootstrap", row.bootstrap),
        legacy: block("legacy", row.legacyRoute),
      };
    } finally {
      clearTimeout(timer);
    }
  };
}
