import { getOrCreateSessionId } from "../runtime/session.js";
import { EVENT_PATHS } from "../contracts/events.js";

const ARTIFACT_VERSION = "1.1.0";
const REQUEST_TIMEOUT_MS = 3000;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SENT_KEY = Symbol.for("anticlone.legacy.v1.sent");
const fallbackSent = new Set<string>();

function isLabOrigin(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "http:" &&
      url.hostname === "127.0.0.1" &&
      url.port !== "" &&
      url.port !== "0" &&
      url.origin === value
    );
  } catch {
    return false;
  }
}

function parseLabEndpoint(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "http:" ||
      url.hostname !== "127.0.0.1" ||
      url.port === "" ||
      url.port === "0" ||
      url.username !== "" ||
      url.password !== "" ||
      !EVENT_PATHS.some((path) => url.pathname === path) ||
      url.search !== "" ||
      url.hash !== ""
    ) {
      return null;
    }
    const normalized = `${url.origin}${url.pathname}`;
    return normalized === value ? normalized : null;
  } catch {
    return null;
  }
}

function getCurrentOrigin(): string | null {
  try {
    const loc = (globalThis as unknown as { location?: { origin?: unknown } })
      .location;
    return typeof loc?.origin === "string" ? loc.origin : null;
  } catch {
    return null;
  }
}

function getSentInstallations(): Set<string> {
  try {
    const host = globalThis as unknown as Record<PropertyKey, unknown>;
    const existing = host[SENT_KEY];
    if (existing instanceof Set) {
      return existing as Set<string>;
    }
    const created = new Set<string>();
    host[SENT_KEY] = created;
    return created;
  } catch {
    return fallbackSent;
  }
}

function clearTimer(timer: ReturnType<typeof setTimeout> | undefined): void {
  if (timer === undefined) return;
  try {
    clearTimeout(timer);
  } catch {
    // Silent failure
  }
}

export function legacy(
  installationId: string,
  endpoint: string,
  allowedOrigins: readonly string[],
  reportLabPath = false,
): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (
      typeof installationId !== "string" ||
      !UUID_PATTERN.test(installationId) ||
      !Array.isArray(allowedOrigins)
    ) {
      return;
    }

    const currentOrigin = getCurrentOrigin();
    if (!isLabOrigin(currentOrigin)) return;
    if (!allowedOrigins.some((origin) => origin === currentOrigin)) return;

    const targetEndpoint = parseLabEndpoint(endpoint);
    if (targetEndpoint === null) return;

    const sent = getSentInstallations();
    const dedupeKey = installationId.toLowerCase();
    if (sent.has(dedupeKey)) return;

    if (
      typeof globalThis.crypto?.randomUUID !== "function" ||
      typeof globalThis.fetch !== "function"
    ) {
      return;
    }

    const eventId = globalThis.crypto.randomUUID();
    if (typeof eventId !== "string" || !UUID_PATTERN.test(eventId)) return;

    const path =
      reportLabPath === true ? globalThis.location?.pathname : undefined;
    sent.add(dedupeKey);

    const controller =
      typeof AbortController === "function" ? new AbortController() : undefined;
    if (controller !== undefined) {
      timer = setTimeout(() => {
        try {
          controller.abort();
        } catch {
          // Silent failure
        }
      }, REQUEST_TIMEOUT_MS);
    }

    void getOrCreateSessionId(
      installationId,
      Date.now(),
      new URL("/v1/sessions/heartbeat", targetEndpoint).toString(),
    )
      .then((sessionId) =>
        globalThis.fetch(targetEndpoint, {
          method: "POST",
          mode: "cors",
          credentials: "omit",
          cache: "no-store",
          redirect: "error",
          referrerPolicy: "no-referrer",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            schemaVersion: 1,
            eventId,
            installationId,
            source: "legacy",
            artifactVersion: ARTIFACT_VERSION,
            context: "http",
            ...(path === "/" || path === "/vendas" ? { pagePath: path } : {}),
            origin: currentOrigin,
            observedAt: new Date().toISOString(),
            ...(sessionId ? { sessionId } : {}),
          }),
          ...(controller ? { signal: controller.signal } : {}),
        }),
      )
      .catch(() => undefined)
      .finally(() => {
        clearTimer(timer);
      });
  } catch {
    clearTimer(timer);
  }
}
