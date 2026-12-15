import type { Observation } from "../contracts/index.js";
import { EVENT_PATHS } from "../contracts/events.js";
import { getOrCreateSessionId } from "./session.js";

const started = new Set<string>();
const labOrigin = /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/;

export function runtime(
  installationId: string,
  endpoint: string,
  allowedOrigins: readonly string[],
  reportLabPath = false,
): void {
  try {
    const origin = location.origin;
    if (
      started.has(installationId) ||
      !labOrigin.test(origin) ||
      !Array.isArray(allowedOrigins) ||
      !allowedOrigins.includes(origin)
    )
      return;

    const target = new URL(endpoint);
    if (
      !labOrigin.test(target.origin) ||
      !EVENT_PATHS.some((path) => endpoint === target.origin + path)
    )
      return;

    const path = reportLabPath === true ? location.pathname : undefined;
    started.add(installationId);
    void (async () => {
      try {
        const sessionId = await getOrCreateSessionId(
          installationId,
          Date.now(),
          new URL("/v1/sessions/heartbeat", endpoint).toString(),
        );
        const observation: Observation = {
          schemaVersion: 1,
          eventId: crypto.randomUUID(),
          installationId,
          source: "runtime",
          artifactVersion: "1.1.0",
          context: "http",
          ...(path === "/" || path === "/vendas" ? { pagePath: path } : {}),
          origin,
          ...(sessionId ? { sessionId } : {}),
        };
        await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(observation),
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
          signal: AbortSignal.timeout(3000),
        });
      } catch {
        // Measurement failure never blocks the page.
      }
    })();
  } catch {
    // A página deve continuar funcionando mesmo sem as APIs do navegador.
  }
}
