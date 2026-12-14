import { describe, expect, it } from "vitest";
import { advanceExecution, type ExecutionDecision } from "./execution.js";

const id = (n: number) =>
  `21600000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const at = "2026-01-01T00:00:00.000Z";
const later = "2026-01-01T00:00:00.001Z";
const expiresAt = "2026-01-02T00:00:00.000Z";
const page = {
  attemptId: id(1),
  projectId: id(2),
  installationId: id(3),
  origin: "http://127.0.0.1:4331",
  path: "/vendas",
  sessionHash: "a".repeat(64),
  original: "http://127.0.0.1:4330",
  category: "paid",
  action: "page",
  cta: null,
  destination: "/",
  revisions: { page: id(4), cta: null, policies: id(5), percentages: id(6) },
  eligible: true,
  selected: true,
  percentage: 50,
  evaluatedAt: at,
  expiresAt,
} as const satisfies ExecutionDecision;
const conversion = {
  ...page,
  attemptId: id(7),
  action: "conversion",
  cta: "/checkout",
  destination: "/checkout/premium",
  revisions: { ...page.revisions, cta: id(8) },
} as const satisfies ExecutionDecision;
const deadline = { kind: "pageDeadline", at: later };
const nav = { kind: "navigation", at };
const click = { kind: "click", at };
const redirect = { kind: "redirect", status: 303, at };
const uncertain = { kind: "uncertain", at };
const arrival = {
  kind: "destination",
  origin: page.original,
  path: page.destination,
  status: 200,
  at: later,
};
const failure = { ...arrival, status: 503 };
const start = () => advanceExecution(null, page, nav, at);

describe("execução sintética por tentativa", () => {
  it("preserva a decisão entre fontes e separa ações na mesma sessão", () => {
    const runtime = advanceExecution(null, page, null, at);
    expect(runtime.state).toBe("selected");
    const legacy = advanceExecution(runtime, structuredClone(page), nav, at);
    expect(legacy).toEqual(start());
    expect(advanceExecution(legacy, page, nav, at)).toEqual(legacy);
    const cta = advanceExecution(null, conversion, click, at);
    expect(cta.state).toBe("attempted");
    expect(cta.decision.sessionHash).toBe(legacy.decision.sessionHash);
    expect(
      advanceExecution(
        cta,
        conversion,
        { ...arrival, path: conversion.destination },
        later,
      ).state,
    ).toBe("arrived");
    expect(() => advanceExecution(legacy, conversion, click, at)).toThrow(
      TypeError,
    );
    expect(runtime.events).toEqual([]);
  });
  it("reconstrói o histórico sem confiar no estado declarado nem aceitar duplicação", () => {
    const prior = structuredClone(start());
    const done = advanceExecution(prior, page, arrival, later);
    expect(done.state).toBe("arrived");
    expect(Object.isFrozen(done.decision.revisions)).toBe(true);
    expect(Object.isFrozen(done.events[0])).toBe(true);
    expect(() =>
      advanceExecution({ ...prior, state: "arrived" }, page, null, later),
    ).toThrow(TypeError);
    expect(() =>
      advanceExecution(
        { ...prior, events: [...prior.events, ...prior.events] },
        page,
        null,
        later,
      ),
    ).toThrow(TypeError);
    expect(() =>
      advanceExecution(
        {
          ...prior,
          get state(): never {
            throw Error("private");
          },
        },
        page,
        null,
        later,
      ),
    ).toThrow(TypeError);
  });
  it("exige navegação ou clique correspondente antes de qualquer resultado", () => {
    for (const signal of [click, redirect, uncertain, arrival, failure])
      expect(() => advanceExecution(null, page, signal, later)).toThrow(
        TypeError,
      );
    for (const signal of [
      nav,
      redirect,
      { ...arrival, path: conversion.destination },
    ])
      expect(() => advanceExecution(null, conversion, signal, later)).toThrow(
        TypeError,
      );
  });
  it.each([
    { percentage: 100, eligible: false },
    { percentage: 50, eligible: false },
    { percentage: 0, eligible: false },
    { percentage: 0, eligible: true },
    { percentage: null, eligible: true },
    { percentage: 50, eligible: true },
    { percentage: null, eligible: false, category: "unavailable" },
  ])("preserva $percentage e eligible=$eligible sem iniciar", (partial) => {
    const d = { ...page, ...partial, selected: false };
    const result = advanceExecution(null, d, null, at);
    expect(result.decision).toEqual(d);
    expect(result.state).toBe("notSelected");
    expect(() => advanceExecution(result, d, nav, at)).toThrow(TypeError);
  });
  it("cancela a página no limite anti-flicker e preserva o terminal em replay", () => {
    const selected = advanceExecution(null, page, null, at);
    const cancelled = advanceExecution(selected, page, deadline, later);
    expect(cancelled.state).toBe("cancelled");
    expect(cancelled.events).toEqual([deadline]);
    const after = "2026-01-01T00:00:00.002Z";
    expect(advanceExecution(cancelled, page, deadline, after)).toEqual(
      cancelled,
    );
    expect(advanceExecution(cancelled, page, null, after)).toEqual(cancelled);
    for (const event of [
      deadline,
      nav,
      redirect,
      uncertain,
      arrival,
      failure,
    ]) {
      expect(() =>
        advanceExecution(cancelled, page, { ...event, at: after }, after),
      ).toThrow(TypeError);
    }
    expect(() =>
      advanceExecution(cancelled, page, deadline, expiresAt),
    ).toThrow(TypeError);
  });

  it("recusa o limite após início mesmo em empate com a navegação", () => {
    const started = advanceExecution(null, page, { ...nav, at: later }, later);
    const redirected = advanceExecution(start(), page, redirect, at);
    for (const prior of [
      started,
      redirected,
      advanceExecution(redirected, page, uncertain, at),
      advanceExecution(start(), page, arrival, later),
      advanceExecution(start(), page, failure, later),
    ]) {
      expect(() => advanceExecution(prior, page, deadline, later)).toThrow(
        TypeError,
      );
    }
  });

  it("mantém CTA selecionado sem clique e recusa cancelamento de página", () => {
    const selected = advanceExecution(null, conversion, null, at);
    expect(selected).toMatchObject({ state: "selected", events: [] });
    expect(advanceExecution(selected, conversion, null, later)).toEqual(
      selected,
    );
    expect(() =>
      advanceExecution(selected, conversion, deadline, later),
    ).toThrow(TypeError);
    expect(
      advanceExecution(selected, conversion, { ...click, at: later }, later)
        .state,
    ).toBe("attempted");
  });

  it("exige seleção, horário válido e sinal fechado para cancelar", () => {
    expect(() =>
      advanceExecution(null, { ...page, selected: false }, deadline, later),
    ).toThrow(TypeError);
    expect(() => advanceExecution(null, page, deadline, at)).toThrow(TypeError);
    expect(() => advanceExecution(null, page, deadline, expiresAt)).toThrow(
      TypeError,
    );
    for (const extra of [
      { url: page.original },
      { detail: "private" },
      { at: "2025-12-31T23:59:59.999Z" },
    ]) {
      expect(() =>
        advanceExecution(null, page, { ...deadline, ...extra }, later),
      ).toThrow(TypeError);
    }
  });

  it("303 e incerteza aceitam confirmação tardia sem promover sinais intermediários", () => {
    const sent = advanceExecution(start(), page, redirect, at);
    expect(sent.state).toBe("attempted");
    const pending = advanceExecution(sent, page, uncertain, at);
    expect(pending.state).toBe("uncertain");
    const done = advanceExecution(pending, page, arrival, later);
    expect(done.state).toBe("arrived");
    for (const replay of [nav, redirect, uncertain, arrival])
      expect(advanceExecution(done, page, replay, later)).toEqual(done);
    expect(() =>
      advanceExecution(done, page, { ...nav, at: later }, later),
    ).toThrow(TypeError);
  });
  it.each([
    [arrival, failure, "arrived"],
    [failure, arrival, "failed"],
  ] as const)(
    "preserva o primeiro terminal %j em corrida",
    (first, other, state) => {
      const done = advanceExecution(start(), page, first, later);
      expect(done.state).toBe(state);
      expect(advanceExecution(done, page, first, later)).toEqual(done);
      for (const signal of [other, { ...uncertain, at: later }, redirect])
        expect(() => advanceExecution(done, page, signal, later)).toThrow(
          TypeError,
        );
      expect(
        advanceExecution(
          advanceExecution(start(), page, uncertain, at),
          page,
          first,
          later,
        ).state,
      ).toBe(state);
    },
  );
  it("recusa qualquer troca de identidade ou avaliação", () => {
    for (const patch of [
      { attemptId: id(9) },
      { projectId: id(9) },
      { installationId: id(9) },
      { origin: "http://127.0.0.1:1234" },
      { path: "/" },
      { sessionHash: "b".repeat(64) },
      { category: "unknown" },
      { destination: "/vendas" },
      { original: "http://127.0.0.1:4567" },
      { revisions: { ...page.revisions, policies: id(9) } },
      { percentage: 60 },
      { expiresAt: "2026-01-01T21:00:00.000Z" },
    ]) {
      const changed = { ...page, ...patch };
      expect(advanceExecution(null, changed, nav, at).state).toBe("attempted");
      expect(() => advanceExecution(start(), changed, arrival, later)).toThrow(
        TypeError,
      );
    }
    const cta = advanceExecution(null, conversion, click, at);
    expect(() =>
      advanceExecution(
        cta,
        { ...conversion, cta: "/checkout/basico" },
        { ...arrival, path: conversion.destination },
        later,
      ),
    ).toThrow(TypeError);
  });
  it("exige resposta final do destino exato sem dados extras", () => {
    for (const signal of [
      { ...arrival, path: "/vendas" },
      { ...arrival, origin: page.origin },
      { ...arrival, status: 303 },
      { ...arrival, status: 204 },
      { ...redirect, status: 200 },
      { ...arrival, kind: "http" },
      { ...failure, error: "private" },
      { ...click, clickId: id(9) },
      {},
    ])
      expect(() => advanceExecution(start(), page, signal, later)).toThrow(
        TypeError,
      );
  });
  it("recusa formatos, segredos, acessores e decisões incoerentes", () => {
    for (const patch of [
      { sessionId: id(9) },
      { sessionHash: id(9) },
      { origin: "http://example.test:1234" },
      { origin: page.origin + "/" },
      { original: page.origin },
      { original: "http://127.0.0.1:65536" },
      { path: "/?id=private" },
      { destination: "/checkout" },
      { cta: "/checkout" },
      { category: "unavailable" },
      { category: "bad" },
      { attemptId: "bad" },
      { revisions: { ...page.revisions, extra: true } },
      { percentage: null },
      { percentage: 100, eligible: false },
      { percentage: 0 },
      { percentage: 110 },
      { percentage: 5 },
      { percentage: 100, selected: false },
      { eligible: false },
      { selected: 1 },
      { evaluatedAt: "2026-02-30T00:00:00.000Z" },
      { expiresAt: "2026-01-02T00:00:00.001Z" },
    ])
      expect(() =>
        advanceExecution(null, { ...page, ...patch }, null, at),
      ).toThrow(/^Execução local inválida\.$/);
    expect(() =>
      advanceExecution(
        null,
        {
          ...page,
          get origin() {
            throw Error("private");
          },
        },
        null,
        at,
      ),
    ).toThrow(TypeError);
    expect(() =>
      advanceExecution(null, { ...conversion, cta: "/" }, null, at),
    ).toThrow(TypeError);
  });
  it("aplica limite exclusivo ao relógio atual inclusive em replays e não renova", () => {
    const end = "2026-01-01T23:59:59.999Z";
    const done = advanceExecution(start(), page, { ...arrival, at: end }, end);
    expect(done.decision.expiresAt).toBe(expiresAt);
    expect(() => advanceExecution(done, page, nav, expiresAt)).toThrow(
      TypeError,
    );
    expect(() => advanceExecution(start(), page, arrival, expiresAt)).toThrow(
      TypeError,
    );
    expect(() => advanceExecution(null, page, null, expiresAt)).toThrow(
      TypeError,
    );
    expect(() => advanceExecution(start(), page, arrival, at)).toThrow(
      TypeError,
    );
    expect(() =>
      advanceExecution(
        null,
        page,
        { ...nav, at: "2025-12-31T23:59:59.999Z" },
        at,
      ),
    ).toThrow(TypeError);
    expect(() =>
      advanceExecution(
        advanceExecution(null, page, { ...nav, at: later }, later),
        page,
        redirect,
        later,
      ),
    ).toThrow(TypeError);
  });
});
