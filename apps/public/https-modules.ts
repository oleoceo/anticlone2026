import { createHash } from "node:crypto";
import type { LocalScope } from "./session-links.js";
import { EVENTS_PATH } from "../../packages/contracts/events.js";

const version = "1.2.0";

// Unlike the static lab releases these modules are scoped to a single approved
// page origin and script URL. The server still validates every observation.
export function homologationModules(
  scope: LocalScope,
  hosts: readonly string[],
) {
  const installationDigest = createHash("sha256")
    .update(scope.installation)
    .digest("hex");
  const modules = new Map<string, Buffer>();
  for (const host of hosts) {
    for (const origin of [scope.original, scope.copy]) {
      for (const part of ["bootstrap", "legacy"] as const) {
        const path = "/assets/" + part + "/v" + version + ".js";
        const url = "https://" + host + path;
        const config = JSON.stringify({
          url,
          origin,
          installationDigest,
          endpoint: "https://" + host + EVENTS_PATH,
          source: part === "bootstrap" ? "runtime" : "legacy",
          artifactVersion: version,
        });
        modules.set(
          JSON.stringify([host, origin, path]),
          Buffer.from(`// Authorized HTTPS test observation. No session, page path or navigation.
const config = ${config};
let attempted = false;
export async function ${part}(installationId) {
  try {
    if (attempted || typeof installationId !== "string" || installationId.length !== 36 ||
        location.origin !== config.origin || import.meta.url !== config.url ||
        window !== window.top) return false;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(installationId));
    const hex = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
    if (attempted || hex !== config.installationDigest) return false;
    attempted = true;
    const response = await fetch(config.endpoint, {
      method: "POST", mode: "cors", credentials: "omit", redirect: "error",
      referrerPolicy: "no-referrer", signal: AbortSignal.timeout(3000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        schemaVersion: 1, eventId: crypto.randomUUID(), installationId,
        source: config.source, artifactVersion: config.artifactVersion,
        context: "https", origin: config.origin
      })
    });
    return response.status === 202 && (await response.json()).accepted === true;
  } catch {
    return false;
  }
}
`),
        );
      }
    }
  }
  return (
    host: string | undefined,
    origin: string | undefined,
    path: string | undefined,
  ) => modules.get(JSON.stringify([host, origin, path]));
}
