export interface Observation {
  schemaVersion: 1;
  eventId: string;
  installationId: string;
  source: "runtime" | "legacy";
  artifactVersion: string;
  context: "http" | "https" | "file" | "srcdoc" | "unknown";
  origin?: string | null;
  pagePath?: "/" | "/vendas";
  observedAt?: string;
  sessionId?: string;
}

const fields = new Set<string>([
  "schemaVersion",
  "eventId",
  "installationId",
  "source",
  "artifactVersion",
  "context",
  "origin",
  "pagePath",
  "observedAt",
  "sessionId",
] satisfies (keyof Observation)[]);

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const semver =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

// Reports show numeric releases only. Never echo caller-controlled build labels.
export function displayVersion(value: unknown): string | null {
  return isSemver(value) && !/[+-]/.test(value) && value.length <= 32
    ? value
    : null;
}

function isSemver(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = semver.exec(value);
  if (!match) return false;
  // Numeric prerelease identifiers cannot have leading zeros.
  return !match[1]?.split(".").some((id) => /^0\d+$/.test(id));
}

function isOrigin(value: unknown): value is string | null {
  if (value === null || value === "") return true;
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.origin === value
    );
  } catch {
    return false;
  }
}

function isUtc(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value)
  ) {
    return false;
  }
  // Reject dates and hours that Date silently rolls into the next day.
  const date = new Date(value);
  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 19) === value.slice(0, 19)
  );
}

export function parseObservation(input: unknown): Observation {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Invalid observation");
  }

  const data: Record<string, unknown> = Object.create(null);
  for (const key of Reflect.ownKeys(input)) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    if (
      typeof key !== "string" ||
      !fields.has(key) ||
      !descriptor ||
      !("value" in descriptor)
    ) {
      throw new Error("Invalid observation field");
    }
    data[key] = descriptor.value;
  }

  const {
    schemaVersion,
    eventId,
    installationId,
    source,
    artifactVersion,
    context,
    origin,
    pagePath,
    observedAt,
    sessionId,
  } = data;
  if (
    schemaVersion !== 1 ||
    typeof eventId !== "string" ||
    !uuid.test(eventId) ||
    typeof installationId !== "string" ||
    !uuid.test(installationId) ||
    (source !== "runtime" && source !== "legacy") ||
    !isSemver(artifactVersion) ||
    (context !== "http" &&
      context !== "https" &&
      context !== "file" &&
      context !== "srcdoc" &&
      context !== "unknown")
  ) {
    throw new Error("Invalid observation");
  }

  const result: Observation = {
    schemaVersion,
    eventId,
    installationId,
    source,
    artifactVersion,
    context,
  };
  if ("origin" in data) {
    if (!isOrigin(origin)) throw new Error("Invalid origin");
    result.origin = origin;
  }
  if ("pagePath" in data) {
    // isOrigin already checks canonical serialization and the port upper bound.
    if (
      (pagePath !== "/" && pagePath !== "/vendas") ||
      context !== "http" ||
      artifactVersion !== "1.1.0" ||
      !result.origin ||
      !/^http:\/\/127\.0\.0\.1:[1-9]\d*$/.test(result.origin)
    ) {
      throw new Error("Invalid pagePath");
    }
    result.pagePath = pagePath;
  }
  if ("observedAt" in data) {
    if (!isUtc(observedAt)) throw new Error("Invalid observedAt");
    result.observedAt = observedAt;
  }
  if ("sessionId" in data) {
    if (
      typeof sessionId !== "string" ||
      sessionId.toLowerCase() === eventId.toLowerCase() ||
      sessionId.toLowerCase() === installationId.toLowerCase() ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        sessionId,
      ) ||
      (context !== "http" && context !== "https") ||
      typeof origin !== "string" ||
      origin === ""
    ) {
      throw new Error("Invalid sessionId");
    }
    result.sessionId = sessionId.toLowerCase();
  }
  return result;
}
