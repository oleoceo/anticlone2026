import { it, expect } from "vitest";
import { evaluateLab, type LabSnapshot } from "./evaluate.js";
const original = "http://127.0.0.1:4330",
  copy = "http://127.0.0.1:4331";
const ids = {
  projectId: crypto.randomUUID(),
  installationId: crypto.randomUUID(),
};
const context = {
  ...ids,
  origin: copy,
  authorizedSessionId: crypto.randomUUID(),
};
const policy = {
  enabled: true,
  paused: false,
  destination: original + "/vendas",
};
const rates = { paid: 100, organic: 0, unknown: 100, referral: 0 };
const snapshot: LabSnapshot = {
  ...ids,
  original,
  copy,
  confirmed: true,
  checkedAtMs: 100,
  session: { id: context.authorizedSessionId, expiresAtMs: 101 },
  archived: false,
  authorizedRoute: false,
  pagePaused: false,
  protectionPaused: false,
  page: policy,
  conversion: { ...policy, destination: original + "/checkout" },
  percentages: { page: rates, conversion: { ...rates, unknown: 0 } },
};
it.each([
  { archived: true },
  { authorizedRoute: true },
  { confirmed: false },
  { pagePaused: true },
  { protectionPaused: true },
  { original: copy },
  { copy: original },
  { installationId: crypto.randomUUID() },
  { projectId: crypto.randomUUID() },
  { original: "https://outside.test" },
])("bloqueia ambas %j", (patch) => {
  const result = evaluateLab({ ...snapshot, ...patch }, context, [], true);
  for (const action of [result.page, result.conversion])
    expect(action).toMatchObject({
      eligible: false,
      selection: null,
      execution: "unconfirmed",
    });
});
it("preserva original e separa ausência de sinais, medição e vínculo", () => {
  expect(
    evaluateLab(snapshot, { ...context, origin: original }, [], true).page
      .eligible,
  ).toBe(false);
  expect(evaluateLab(snapshot, context, null, true).page.blockers).toContain(
    "unavailable",
  );
  expect(
    evaluateLab(snapshot, { ...context, authorizedSessionId: null }, [], true)
      .conversion.blockers,
  ).toContain("unlinked");
  const result = evaluateLab(snapshot, context, [], true);
  expect(result.page.selection?.reason).toBe("included");
  expect(result.conversion.selection?.reason).toBe("disabled");
  expect(result.page.execution).toBe("unconfirmed");
});
it.each([
  { enabled: false },
  { paused: true },
  { destination: copy + "/" },
  { destination: null },
  { destination: original + "/?secret=1" },
  { destination: original + "/../vendas" },
])("isola a política %j", (patch) => {
  const result = evaluateLab(
    { ...snapshot, page: { ...policy, ...patch } },
    context,
    [],
    true,
  );
  expect(result.page.eligible).toBe(false);
  expect(result.conversion.selection?.reason).toBe("disabled");
});
it("prazo de página não desativa CTA", () => {
  const signals = [{ kind: "paid", platform: "meta" }];
  const both = evaluateLab(snapshot, context, signals, true);
  expect(both.page.selection?.selected).toBe(true);
  expect(both.conversion.selection?.selected).toBe(true);
  const late = evaluateLab(snapshot, context, signals, false);
  expect(late.page.blockers).toEqual(["late"]);
  expect(late.conversion).toEqual(both.conversion);
});

it("exige vínculo vigente no instante da avaliação", () => {
  for (const session of [
    null,
    { id: context.authorizedSessionId, expiresAtMs: 100 },
    { id: crypto.randomUUID(), expiresAtMs: 101 },
  ]) {
    expect(
      evaluateLab({ ...snapshot, session }, context, [], true).page.selection,
    ).toBeNull();
  }
});
it("normaliza UUID e exclui 0% dos elegíveis", () => {
  const result = evaluateLab(
    snapshot,
    {
      ...context,
      projectId: context.projectId.toUpperCase(),
      installationId: context.installationId.toUpperCase(),
    },
    [],
    true,
  );
  expect(result.page.eligible).toBe(true);
  expect(result.conversion).toMatchObject({
    eligible: false,
    blockers: ["disabled"],
  });
});

it.each([
  [false, false, "monitor", 0],
  [true, false, "page", 1],
  [false, true, "conversion", 1],
  [true, true, "combined", 2],
] as const)(
  "modo salvo com página %s e conversão %s",
  (page, conversion, mode, selected) => {
    const config = {
      ...snapshot,
      page: { ...policy, enabled: page },
      conversion: { ...snapshot.conversion, enabled: conversion },
      percentages: { page: rates, conversion: rates },
    };
    expect(evaluateLab(config, context, [], true)).toMatchObject({
      mode,
      selected,
    });
    expect(
      evaluateLab({ ...config, pagePaused: true }, context, [], true),
    ).toMatchObject({ mode, selected: 0 });
    expect(evaluateLab(config, context, [], false)).toMatchObject({
      mode,
      selected: conversion ? 1 : 0,
    });
    expect(
      evaluateLab(config, context, [{ kind: "organic" }], true),
    ).toMatchObject({ mode, selected: 0 });
  },
);

it.each([
  "/",
  "/vendas",
  "/pagina/teste",
  "/oferta/../checkout",
  "/oferta/abc?x",
  "/oferta/" + "a".repeat(65),
])("recusa destino de CTA %s", (path) => {
  expect(
    evaluateLab(
      { ...snapshot, conversion: { ...policy, destination: original + path } },
      context,
      [],
      true,
    ).conversion.blockers,
  ).toContain("invalid_destination");
});
