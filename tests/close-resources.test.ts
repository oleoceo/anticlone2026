import { expect, test } from "vitest";
import { closeResources } from "./close-resources.js";

test("T4 • aguarda cada fechamento na ordem fornecida", async () => {
  const events: string[] = [];
  const close = (name: string) => async () => {
    events.push("início " + name);
    await Promise.resolve();
    events.push("fim " + name);
  };

  await closeResources([
    close("navegador"),
    close("laboratório"),
    close("pool"),
  ]);

  expect(events).toEqual([
    "início navegador",
    "fim navegador",
    "início laboratório",
    "fim laboratório",
    "início pool",
    "fim pool",
  ]);
});

test("T4 • continua após falhas síncrona e assíncrona e reúne ambas ao final", async () => {
  const events: string[] = [];
  const sync = new Error("Falha no navegador");
  const deferred = new Error("Falha no laboratório");
  const failure: unknown = await closeResources([
    () => {
      events.push("navegador");
      throw sync;
    },
    async () => {
      events.push("início laboratório");
      await Promise.resolve();
      events.push("fim laboratório");
      throw deferred;
    },
    async () => {
      await Promise.resolve();
      events.push("pool");
    },
  ]).catch((error: unknown) => error);

  expect(events).toEqual([
    "navegador",
    "início laboratório",
    "fim laboratório",
    "pool",
  ]);
  expect(failure).toBeInstanceOf(AggregateError);
  if (failure instanceof AggregateError) {
    expect(failure.errors).toHaveLength(2);
    expect(failure.errors[0]).toBe(sync);
    expect(failure.errors[1]).toBe(deferred);
  }
});

test("T4 • aceita uma lista vazia de recursos", async () => {
  await expect(closeResources([])).resolves.toBeUndefined();
});
