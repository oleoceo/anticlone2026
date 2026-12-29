import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import {
  evaluateLab,
  type LabSnapshot,
} from "../packages/policies/evaluate.js";
import {
  advanceExecution,
  type ExecutionDecision,
} from "../packages/policies/execution.js";

const loopback = {
  original: "http://127.0.0.1:4330",
  copy: "http://127.0.0.1:4331",
};
const https = {
  original: "https://original.example.test",
  copy: "https://copia.example.test",
};
const pageDestination = "/pagina/teste";
const ctaDestination = "/oferta/teste";
const evaluatedAt = "2030-01-01T00:00:00.000Z";
const attemptedAt = "2030-01-01T00:00:00.010Z";
const redirectedAt = "2030-01-01T00:00:00.020Z";
const arrivedAt = "2030-01-01T00:00:00.030Z";
const expiresAt = "2030-01-01T00:01:00.000Z";

function evaluate(origins: typeof loopback) {
  const ids = { projectId: randomUUID(), installationId: randomUUID() };
  const sessionId = randomUUID();
  const rates = { paid: 100, organic: 0, referral: 0, unknown: 0 };
  const snapshot: LabSnapshot = {
    ...ids,
    ...origins,
    archived: false,
    pagePaused: false,
    protectionPaused: false,
    authorizedRoute: false,
    confirmed: true,
    checkedAtMs: Date.parse(evaluatedAt),
    session: { id: sessionId, expiresAtMs: Date.parse(expiresAt) },
    percentages: { page: rates, conversion: rates },
    page: {
      enabled: true,
      paused: false,
      destination: origins.original + pageDestination,
    },
    conversion: {
      enabled: true,
      paused: false,
      destination: origins.original + ctaDestination,
    },
  };
  const context = {
    ...ids,
    origin: origins.copy,
    authorizedSessionId: sessionId,
  };
  const result = evaluateLab(snapshot, context, [{ kind: "paid" }], true);
  return { ids, result };
}

function localDecision(action: ExecutionDecision["action"]): ExecutionDecision {
  const { ids, result } = evaluate(loopback);
  expect(result.selected).toBe(2);
  const outcome = result[action];
  expect(outcome).toMatchObject({
    eligible: true,
    blockers: [],
    selection: { selected: true, percentage: 100 },
    execution: "unconfirmed",
  });
  const base = {
    ...ids,
    attemptId: randomUUID(),
    origin: loopback.copy,
    original: loopback.original,
    path: "/vendas" as const,
    sessionHash: "a".repeat(64),
    category: result.attribution.category,
    eligible: outcome.eligible,
    selected: outcome.selection?.selected === true,
    percentage: outcome.selection?.percentage ?? null,
    evaluatedAt,
    expiresAt,
  };
  const revisions = {
    page: randomUUID(),
    policies: randomUUID(),
    percentages: randomUUID(),
  };
  return action === "page"
    ? {
        ...base,
        action,
        cta: null,
        destination: pageDestination,
        revisions: { ...revisions, cta: null },
      }
    : {
        ...base,
        action,
        cta: "/checkout/basico",
        destination: ctaDestination,
        revisions: { ...revisions, cta: randomUUID() },
      };
}

test.each([
  https,
  { original: https.original, copy: loopback.copy },
  { original: loopback.original, copy: https.copy },
])(
  "recusa decisão fora do par loopback mesmo com confirmação alegada %j",
  (origins) => {
    const { result } = evaluate(origins);
    expect(result.mode).toBe("combined");
    expect(result.attribution.category).toBe("paid");
    expect(result.selected).toBe(0);
    for (const action of [result.page, result.conversion]) {
      expect(action).toEqual({
        eligible: false,
        blockers: ["outside_lab_copy"],
        selection: null,
        execution: "unconfirmed",
      });
    }
  },
);

test.each(["page", "conversion"] as const)(
  "%s distingue tentativa de chegada e mantém o recibo restrito à decisão local",
  (action) => {
    const decision = localDecision(action);
    const initial = advanceExecution(null, decision, null, evaluatedAt);
    expect(initial).toEqual({ decision, state: "selected", events: [] });

    const start = {
      kind: action === "page" ? "navigation" : "click",
      at: attemptedAt,
    };
    const wrongStart = {
      ...start,
      kind: action === "page" ? "click" : "navigation",
    };
    expect(() =>
      advanceExecution(initial, decision, wrongStart, attemptedAt),
    ).toThrow(TypeError);
    const attempted = advanceExecution(initial, decision, start, attemptedAt);
    expect(attempted.state).toBe("attempted");
    expect(attempted.events).toEqual([start]);

    const redirect = { kind: "redirect", at: redirectedAt, status: 303 };
    const redirected = advanceExecution(
      attempted,
      decision,
      redirect,
      redirectedAt,
    );
    expect(redirected.state).toBe("attempted");
    expect(redirected.events).toEqual([start, redirect]);

    const receipt = {
      kind: "destination",
      at: arrivedAt,
      status: 200,
      origin: decision.original,
      path: decision.destination,
    };
    expect(() =>
      advanceExecution(initial, decision, receipt, arrivedAt),
    ).toThrow(TypeError);
    for (const scope of [
      { original: https.original, origin: https.copy },
      { original: https.original, origin: loopback.copy },
      { original: loopback.original, origin: https.copy },
    ]) {
      const claimed = { ...decision, ...scope };
      expect(() => advanceExecution(null, claimed, null, evaluatedAt)).toThrow(
        TypeError,
      );
      expect(() =>
        advanceExecution(
          null,
          claimed,
          { ...receipt, origin: scope.original },
          arrivedAt,
        ),
      ).toThrow(TypeError);
    }
    for (const proof of [
      { ...receipt, origin: https.original },
      {
        ...receipt,
        path: action === "page" ? ctaDestination : pageDestination,
      },
    ]) {
      expect(() =>
        advanceExecution(redirected, decision, proof, arrivedAt),
      ).toThrow(TypeError);
    }

    for (const [field, revision] of Object.entries(decision.revisions)) {
      if (revision === null) continue;
      const changed = {
        ...decision,
        revisions: { ...decision.revisions, [field]: randomUUID() },
      };
      expect(() =>
        advanceExecution(redirected, changed, receipt, arrivedAt),
      ).toThrow(TypeError);
    }

    const arrived = advanceExecution(redirected, decision, receipt, arrivedAt);
    expect(arrived).toEqual({
      decision,
      state: "arrived",
      events: [start, redirect, receipt],
    });
  },
);
