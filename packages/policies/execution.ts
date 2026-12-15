import type { TrafficAttribution } from "../analytics/traffic.js";
import {
  isPageDestination,
  isCtaDestination,
  type PageDestination,
  type CtaDestination,
  ctaPaths,
  type CtaPath,
} from "./checkout.js";

type Route = "/" | "/vendas";
export type ExecutionDecision = Readonly<
  {
    attemptId: string;
    projectId: string;
    installationId: string;
    origin: string;
    path: Route;
    sessionHash: string;
    category: TrafficAttribution["category"];
    original: string;
    revisions: Readonly<{
      page: string;
      cta: string | null;
      policies: string;
      percentages: string;
    }>;
    eligible: boolean;
    selected: boolean;
    percentage: number | null;
    evaluatedAt: string;
    expiresAt: string;
  } & (
    | { action: "page"; cta: null; destination: PageDestination }
    | { action: "conversion"; cta: CtaPath; destination: CtaDestination }
  )
>;

export type ExecutionEvent = Readonly<
  { at: string } &
    // O laboratório sinaliza o fim da janela anti-flicker antes de navegar.
    (
      | { kind: "pageDeadline" }
      | { kind: "navigation" | "click" | "uncertain" }
      | { kind: "redirect"; status: 303 }
      | {
          kind: "destination";
          origin: string;
          path: PageDestination | CtaDestination;
          status: 200 | 503;
        }
    )
>;

export type Execution = Readonly<{
  decision: ExecutionDecision;
  state:
    | "notSelected"
    | "selected"
    | "cancelled"
    | "attempted"
    | "uncertain"
    | "failed"
    | "arrived";
  events: readonly ExecutionEvent[];
}>;

function check(valid: unknown): asserts valid {
  if (!valid) throw new TypeError("Execução local inválida.");
}

// Copia somente campos JSON próprios em ordem fixa, sem invocar getters.
function fields(input: unknown, keys: string[]) {
  check(
    input &&
      typeof input === "object" &&
      Object.getPrototypeOf(input) === Object.prototype &&
      Reflect.ownKeys(input).length === keys.length,
  );
  const result: Record<string, unknown> = {};
  for (const key of keys) {
    const prop = Object.getOwnPropertyDescriptor(input, key);
    check(prop?.enumerable && "value" in prop);
    result[key] = prop.value;
  }
  return result;
}

function uuid(value: unknown) {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      value,
    )
  );
}
function local(value: unknown) {
  return (
    typeof value === "string" &&
    /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(value) &&
    URL.canParse(value) &&
    new URL(value).origin === value
  );
}
function utc(value: unknown): asserts value is string {
  check(
    typeof value === "string" &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString() === value,
  );
}

function decision(input: unknown): ExecutionDecision {
  const d = fields(input, [
    "attemptId",
    "projectId",
    "installationId",
    "origin",
    "path",
    "sessionHash",
    "category",
    "original",
    "revisions",
    "eligible",
    "selected",
    "percentage",
    "evaluatedAt",
    "expiresAt",
    "action",
    "cta",
    "destination",
  ]);
  const r = fields(d.revisions, ["page", "cta", "policies", "percentages"]);
  check(
    [
      d.attemptId,
      d.projectId,
      d.installationId,
      r.page,
      r.policies,
      r.percentages,
    ].every(uuid),
  );
  check(local(d.origin) && local(d.original) && d.origin !== d.original);
  check(
    typeof d.sessionHash === "string" && /^[0-9a-f]{64}$/.test(d.sessionHash),
  );
  const route = (p: unknown) => p === "/" || p === "/vendas";
  const checkout = (p: unknown) => ctaPaths.some((path) => path === p);
  check(route(d.path));
  if (d.action === "page")
    check(d.cta === null && r.cta === null && isPageDestination(d.destination));
  else
    check(
      d.action === "conversion" &&
        checkout(d.cta) &&
        uuid(r.cta) &&
        isCtaDestination(d.destination),
    );
  check(
    ["paid", "organic", "referral", "unknown", "unavailable"].some(
      (c) => c === d.category,
    ),
  );
  const p = d.percentage;
  check(typeof d.selected === "boolean" && typeof d.eligible === "boolean");
  if (p !== null) {
    check(
      typeof p === "number" &&
        p >= 0 &&
        p <= 100 &&
        p % 10 === 0 &&
        d.category !== "unavailable",
    );
  }
  if (d.selected) check(d.eligible && p !== null && p > 0);
  if (d.eligible && p === 100) check(d.selected);
  utc(d.evaluatedAt);
  utc(d.expiresAt);
  check(
    d.evaluatedAt < d.expiresAt &&
      Date.parse(d.expiresAt) - Date.parse(d.evaluatedAt) <= 86400000,
  );
  d.revisions = Object.freeze(r);
  return Object.freeze(d) as ExecutionDecision;
}

// Somente o handler final do destino controlado pode emitir destination.
function event(input: unknown, d: ExecutionDecision): ExecutionEvent {
  const kind =
    typeof input === "object" &&
    input &&
    Object.getOwnPropertyDescriptor(input, "kind")?.value;
  const final = kind === "destination";
  const e = fields(
    input,
    final
      ? ["kind", "at", "origin", "path", "status"]
      : kind === "redirect"
        ? ["kind", "at", "status"]
        : ["kind", "at"],
  );
  utc(e.at);
  if (final)
    check(
      e.kind === "destination" &&
        e.origin === d.original &&
        e.path === d.destination &&
        (e.status === 200 || e.status === 503),
    );
  else if (kind === "redirect")
    check(e.kind === "redirect" && e.status === 303);
  else
    check(
      e.kind === "uncertain" ||
        (d.action === "page" && e.kind === "pageDeadline") ||
        e.kind === (d.action === "page" ? "navigation" : "click"),
    );
  return Object.freeze(e) as ExecutionEvent;
}

// O chamador fornece o relógio atual e o escopo autorizado em cada passo.
// A identidade independe da fonte runtime/legacy. Um 303 é apenas redirect.
export function advanceExecution(
  previous: Execution | null,
  input: unknown,
  signal: unknown,
  now: string,
): Execution {
  const d = decision(input);
  utc(now);
  check(d.evaluatedAt <= now && now < d.expiresAt);
  const prior =
    previous === null
      ? null
      : fields(previous, ["decision", "state", "events"]);
  if (prior)
    check(JSON.stringify(d) === JSON.stringify(decision(prior.decision)));
  let state: Execution["state"] = d.selected ? "selected" : "notSelected";
  const events: ExecutionEvent[] = [];
  function apply(raw: unknown) {
    const e = event(raw, d);
    check(e.at <= now && e.at >= d.evaluatedAt);
    const same = events.find((item) => item.kind === e.kind);
    if (same) {
      check(JSON.stringify(same) === JSON.stringify(e));
      return;
    }
    check(e.at >= (events.at(-1)?.at ?? d.evaluatedAt));
    if (
      e.kind === "pageDeadline" ||
      e.kind === "navigation" ||
      e.kind === "click"
    ) {
      check(state === "selected");
      state = e.kind === "pageDeadline" ? "cancelled" : "attempted";
    } else {
      check(state === "attempted" || state === "uncertain");
      if (e.kind === "destination")
        state = e.status === 200 ? "arrived" : "failed";
      else if (e.kind === "uncertain") state = "uncertain";
    }
    events.push(e);
  }
  if (prior) {
    const history = prior.events;
    check(
      Array.isArray(history) &&
        history.length <= 4 &&
        Reflect.ownKeys(history).length === history.length + 1,
    );
    for (let i = 0; i < history.length; i++) {
      const entry = Object.getOwnPropertyDescriptor(history, i);
      check(entry?.enumerable && "value" in entry);
      apply(entry.value);
    }
    check(prior.state === state && history.length === events.length);
  }
  if (signal !== null) apply(signal);
  return Object.freeze({ decision: d, state, events: Object.freeze(events) });
}
