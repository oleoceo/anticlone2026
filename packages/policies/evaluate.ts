import { isPageDestination, isCtaDestination } from "./checkout.js";
import { classifyTraffic } from "../analytics/traffic.js";
import {
  selectTrafficShare,
  type TrafficContext,
  type TrafficAction,
} from "../analytics/traffic-selection.js";
import type { Percentages } from "../analytics/percentages.js";

type Policy = { enabled: boolean; paused: boolean; destination: string | null };
export type LabSnapshot = {
  projectId: string;
  installationId: string;
  original: string;
  copy: string;
  archived: boolean;
  pagePaused: boolean;
  protectionPaused: boolean;
  authorizedRoute: boolean;
  confirmed: boolean;
  checkedAtMs: number;
  session: { id: string; expiresAtMs: number } | null;
  percentages: Percentages;
  page: Policy;
  conversion: Policy;
};

function local(origin: string) {
  if (!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(origin)) return false;
  return URL.canParse(origin) && new URL(origin).origin === origin;
}

// Trusted caller resolves the active lab, route, incident and session together.
export function evaluateLab(
  snapshot: LabSnapshot,
  context: TrafficContext,
  signals: unknown,
  withinPageDeadline: boolean,
) {
  const attribution = classifyTraffic(signals);
  const scoped =
    local(snapshot.original) &&
    local(snapshot.copy) &&
    snapshot.original !== snapshot.copy &&
    snapshot.projectId.toLowerCase() === context.projectId.toLowerCase() &&
    snapshot.installationId.toLowerCase() ===
      context.installationId.toLowerCase() &&
    context.origin === snapshot.copy;
  function evaluate(action: TrafficAction) {
    const policy = snapshot[action];
    const blockers: string[] = [];
    if (!scoped) blockers.push("outside_lab_copy");
    if (snapshot.authorizedRoute !== false) blockers.push("authorized_route");
    if (snapshot.confirmed !== true) blockers.push("unconfirmed");
    if (snapshot.archived !== false) blockers.push("archived");
    if (
      snapshot.protectionPaused !== false ||
      snapshot.pagePaused !== false ||
      policy.paused !== false
    )
      blockers.push("paused");
    if (policy.enabled !== true) blockers.push("inactive");
    if (action === "page" && withinPageDeadline !== true) blockers.push("late");
    const path =
      typeof policy.destination === "string" &&
      policy.destination.startsWith(snapshot.original + "/")
        ? policy.destination.slice(snapshot.original.length)
        : null;
    if (
      !(action === "conversion"
        ? isCtaDestination(path)
        : isPageDestination(path))
    )
      blockers.push("invalid_destination");
    if (
      !context.authorizedSessionId ||
      !snapshot.session ||
      snapshot.session.id.toLowerCase() !==
        context.authorizedSessionId.toLowerCase() ||
      !Number.isSafeInteger(snapshot.checkedAtMs) ||
      !Number.isSafeInteger(snapshot.session.expiresAtMs) ||
      snapshot.session.expiresAtMs <= snapshot.checkedAtMs
    )
      blockers.push("unlinked");
    if (attribution.category === "unavailable") blockers.push("unavailable");
    if (blockers.length)
      return {
        eligible: false,
        blockers,
        selection: null,
        execution: "unconfirmed" as const,
      };
    const selection = selectTrafficShare(
      snapshot.percentages,
      context,
      action,
      attribution.category,
    );
    if (selection.reason === "disabled") blockers.push("disabled");
    return {
      eligible: blockers.length === 0,
      blockers,
      selection,
      execution: "unconfirmed" as const,
    };
  }
  const page = evaluate("page");
  const conversion = evaluate("conversion");
  const enabled = snapshot.page.enabled === true;
  const cta = snapshot.conversion.enabled === true;
  const mode: "combined" | "page" | "conversion" | "monitor" = enabled
    ? cta
      ? "combined"
      : "page"
    : cta
      ? "conversion"
      : "monitor";
  const selected = [page, conversion].filter(
    (action) => action.eligible && action.selection?.selected === true,
  ).length;
  return {
    mode,
    selected,
    attribution,
    page,
    conversion,
  };
}
