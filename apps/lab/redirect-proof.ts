import type { EventEmitter } from "node:events";

export const receiptLifetimeMs = 10_000;

// Install the barrier before a receipt can be seen by the destination.
// The normal close after finish can precede the database commit.
export function redirectProof(
  response: EventEmitter,
  persist: () => Promise<boolean>,
  release: (arrived: boolean) => void,
) {
  const until = performance.now() + receiptLifetimeMs;
  let released = false;
  let resolve!: (success: boolean) => void;
  const redirect = new Promise<boolean>((done) => {
    resolve = done;
  });
  const timer = setTimeout(abort, receiptLifetimeMs).unref();

  function settle(arrived: boolean) {
    if (released) return;
    released = true;
    clearTimeout(timer);
    response.off("finish", finish);
    response.off("close", abort);
    response.off("error", abort);
    resolve(false);
    release(arrived);
  }
  function abort() {
    settle(false);
  }
  async function finish() {
    response.off("close", abort);
    try {
      if (
        performance.now() < until &&
        (await persist()) &&
        performance.now() < until
      ) {
        resolve(true);
        return;
      }
    } catch {
      // A failed write cannot authorize arrival.
    }
    abort();
  }
  response.once("close", abort);
  response.once("error", abort);
  response.once("finish", finish);

  return {
    abort,
    async claim() {
      if (!(await redirect) || released || performance.now() >= until) {
        abort();
        return false;
      }
      settle(true);
      return true;
    },
  };
}
