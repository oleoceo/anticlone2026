import { EventEmitter } from "node:events";
import { afterEach, expect, test, vi } from "vitest";
import {
  redirectProof,
  receiptLifetimeMs,
} from "../apps/lab/redirect-proof.js";

afterEach(() => vi.useRealTimers());

function barrier() {
  const response = new EventEmitter();
  const release = vi.fn();
  let complete!: (ok: boolean) => void;
  const gate = new Promise<boolean>((resolve) => {
    complete = resolve;
  });
  const persist = vi.fn(() => gate);
  const proof = redirectProof(response, persist, release);
  return { proof, response, release, persist, complete };
}

test("T3 • chegada anterior ao finish espera também o commit do 303 e só é consumida uma vez", async () => {
  const { proof, response, persist, release, complete } = barrier();
  const first = proof.claim(),
    replay = proof.claim();
  await Promise.resolve();
  expect(persist).not.toHaveBeenCalled();
  response.emit("finish");
  response.emit("close");
  expect(persist).toHaveBeenCalledTimes(1);
  await Promise.resolve();
  expect(release).not.toHaveBeenCalled();
  complete(true);
  expect(await Promise.all([first, replay])).toEqual([true, false]);
  expect(release.mock.calls).toEqual([[true]]);
});

test.each(["close", "error"])(
  "T3 • %s antes do finish libera a chegada sem prova",
  async (event) => {
    const { proof, response, persist, release } = barrier();
    const arrival = proof.claim();
    response.emit(event);
    response.emit("finish");
    expect(await arrival).toBe(false);
    expect(persist).not.toHaveBeenCalled();
    expect(release.mock.calls).toEqual([[false]]);
  },
);

test("T3 • falha na escrita do 303 não confirma nem mantém a espera", async () => {
  const { proof, response, persist, release } = barrier();
  persist.mockRejectedValueOnce(Error("synthetic"));
  const arrival = proof.claim();
  response.emit("finish");
  expect(await arrival).toBe(false);
  expect(await proof.claim()).toBe(false);
  expect(release.mock.calls).toEqual([[false]]);
});

test.each([true, false])(
  "T3 • timeout libera chegada mesmo com gravação bloqueada (%s)",
  async (finished) => {
    vi.useFakeTimers();
    const { proof, response, complete, release } = barrier();
    const arrival = proof.claim();
    if (finished) response.emit("finish");
    await vi.advanceTimersByTimeAsync(receiptLifetimeMs);
    expect(await arrival).toBe(false);
    complete(true);
    expect(await proof.claim()).toBe(false);
    expect(release.mock.calls).toEqual([[false]]);
  },
);

test("T3 • revalida o relógio ao retomar antes do callback de timeout", async () => {
  const tick = vi.spyOn(performance, "now").mockReturnValue(0);
  try {
    const { proof, response, complete, release } = barrier();
    const arrival = proof.claim();
    response.emit("finish");
    complete(true);
    await Promise.resolve();
    tick.mockReturnValue(receiptLifetimeMs);
    expect(await arrival).toBe(false);
    expect(release.mock.calls).toEqual([[false]]);
  } finally {
    tick.mockRestore();
  }
});
