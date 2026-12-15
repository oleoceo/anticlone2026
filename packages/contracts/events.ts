export const EVENTS_PATH = "/events";
export const COMPAT_EVENTS_PATH = "/v1/observations";
export const EVENT_PATHS = [EVENTS_PATH, COMPAT_EVENTS_PATH] as const;

// The immutable 1.0.0 artifacts validate their original path.
export function eventEndpoint(endpoint: string, release?: string): string {
  return release === "1.0.0"
    ? new URL(COMPAT_EVENTS_PATH, endpoint).href
    : endpoint;
}
