import { expect, it } from "vitest";
import { getOrCreateSessionId } from "./session.js";

it("T5 • reutiliza o ID por 24h desde a atividade e o renova após expirar", async () => {
  const storage = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem(key: string) {
        return storage.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        storage.set(key, value);
      },
    },
  });
  const installation = crypto.randomUUID();
  const first = await getOrCreateSessionId(installation, 1_000);
  expect(first).toMatch(/^[0-9a-f-]{36}$/i);
  expect(
    await getOrCreateSessionId(installation, 1_000 + 23 * 60 * 60 * 1000),
  ).toBe(first);
  expect(
    await getOrCreateSessionId(installation, 1_000 + 23 * 60 * 60 * 1000 + 1),
  ).toBe(first);
  const expired = 1_000 + 47 * 60 * 60 * 1000 + 1;
  const renewed = await getOrCreateSessionId(installation, expired);
  expect(renewed).not.toBe(first);
  expect(await getOrCreateSessionId(installation, expired + 1)).toBe(renewed);
});

it("T5 • mantém ID em memória da página quando o armazenamento falha", async () => {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem() {
        throw Error("blocked");
      },
      setItem() {
        throw Error("blocked");
      },
    },
  });
  const installation = crypto.randomUUID();
  const first = await getOrCreateSessionId(installation, 10_000);
  expect(first).toMatch(/^[0-9a-f-]{36}$/i);
  expect(await getOrCreateSessionId(installation, 20_000)).toBe(first);
});
