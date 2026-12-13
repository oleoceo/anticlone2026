import type { Observation } from "../contracts/index.js";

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
      endpoint !== target.origin + "/v1/observations"
    )
      return;

    const path = reportLabPath === true ? location.pathname : undefined;
    const observation: Observation = {
      schemaVersion: 1,
      eventId: crypto.randomUUID(),
      installationId,
      source: "runtime",
      artifactVersion: "1.1.0",
      context: "http",
      ...(path === "/" || path === "/vendas" ? { pagePath: path } : {}),
      origin,
    };
    started.add(installationId);
    void fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(observation),
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      signal: AbortSignal.timeout(3000),
    }).catch(() => undefined);
  } catch {
    // A página deve continuar funcionando mesmo sem as APIs do navegador.
  }
}
