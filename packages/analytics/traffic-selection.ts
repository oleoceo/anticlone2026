import { createHash } from "node:crypto";
import type { Percentages } from "./percentages.js";
import { parsePercentages, percentageFor } from "./percentages.js";
import type { TrafficAttribution } from "./traffic.js";

export type TrafficAction = keyof Percentages;
export type TrafficCategory =
  Exclude<TrafficAttribution["category"], "unavailable"> | "unavailable";
export type TrafficContext = {
  projectId: string;
  installationId: string;
  origin: string;
  authorizedSessionId: string | null;
};
export type TrafficSelection = {
  selected: boolean | null;
  percentage: number | null;
  reason: "unavailable" | "unlinked" | "disabled" | "included" | "excluded";
};

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function canonicalUuid(value: unknown): string {
  if (typeof value !== "string" || !uuid.test(value))
    throw new TypeError("Contexto de seleção inválido.");
  return value.toLowerCase();
}

function readContext(input: unknown): TrafficContext {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new TypeError("Contexto de seleção inválido.");
  const prototype = Object.getPrototypeOf(input);
  const keys = ["projectId", "installationId", "origin", "authorizedSessionId"];
  if (
    (prototype !== Object.prototype && prototype !== null) ||
    Reflect.ownKeys(input).length !== keys.length
  )
    throw new TypeError("Contexto de seleção inválido.");
  const values = new Map<string, unknown>();
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    if (!descriptor?.enumerable || !("value" in descriptor))
      throw new TypeError("Contexto de seleção inválido.");
    values.set(key, descriptor.value);
  }
  const authorizedSessionId = values.get("authorizedSessionId");
  if (authorizedSessionId !== null && typeof authorizedSessionId !== "string")
    throw new TypeError("Contexto de seleção inválido.");
  return {
    projectId: values.get("projectId") as string,
    installationId: values.get("installationId") as string,
    origin: values.get("origin") as string,
    authorizedSessionId,
  };
}

function canonicalOrigin(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(value)
  )
    throw new TypeError("Contexto de seleção inválido.");
  const parsed = new URL(value);
  if (
    parsed.origin !== value ||
    Number(parsed.port) > 65535 ||
    parsed.port === "80"
  )
    throw new TypeError("Contexto de seleção inválido.");
  return value;
}

// Stable unbiased bucket [0, 100). No secret or visitor data is retained.
function bucket(key: readonly string[]): number {
  const input = JSON.stringify(["anticlone-traffic-selection-v1", ...key]);
  const ceiling = Math.floor(0x1_0000_0000 / 100) * 100;
  for (let attempt = 0; ; attempt++) {
    const digest = createHash("sha256").update(`${input}:${attempt}`).digest();
    const value = digest.readUInt32BE(0);
    if (value < ceiling) return value % 100;
  }
}

// This deterministic sample is not policy eligibility, authorization, or an action.
// The caller must provide a synthetic session ID already authorized for the scope.
export function selectTrafficShare(
  input: Percentages,
  context: TrafficContext,
  action: TrafficAction,
  category: TrafficCategory,
): TrafficSelection {
  const percentages = parsePercentages(input);
  context = readContext(context);
  if (action !== "page" && action !== "conversion")
    throw new TypeError("Ação inválida.");
  if (
    !["paid", "organic", "referral", "unknown", "unavailable"].includes(
      category,
    )
  )
    throw new TypeError("Categoria inválida.");
  const projectId = canonicalUuid(context.projectId);
  const installationId = canonicalUuid(context.installationId);
  const origin = canonicalOrigin(context.origin);
  if (category === "unavailable")
    return { selected: null, percentage: null, reason: "unavailable" };
  if (context.authorizedSessionId === null)
    return { selected: null, percentage: null, reason: "unlinked" };
  const sessionId = canonicalUuid(context.authorizedSessionId);
  const percentage = percentageFor(percentages, action, category);
  if (percentage === null)
    return { selected: null, percentage: null, reason: "unavailable" };
  if (percentage === 0)
    return { selected: false, percentage, reason: "disabled" };
  const selected =
    bucket([projectId, installationId, origin, sessionId, action, category]) <
    percentage;
  return { selected, percentage, reason: selected ? "included" : "excluded" };
}
