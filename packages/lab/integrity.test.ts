import { expect, it, vi } from "vitest";
import { evaluateIntegrity } from "../../apps/lab/integrity.js";

const manifest = {
  bootstrap: { "1.0.0": "a".repeat(64), "1.1.0": "b".repeat(64) },
  legacy: { "1.0.0": "c".repeat(64), "1.1.0": "d".repeat(64) },
};
const current = manifest.bootstrap["1.1.0"];

it("checks each component against its own release", () => {
  for (const component of ["bootstrap", "legacy"] as const) {
    for (const version of ["1.0.0", "1.1.0"] as const) {
      const expected = manifest[component][version];
      expect(evaluateIntegrity(manifest, component, version, expected)).toEqual(
        {
          status: "verified",
          expected,
        },
      );
    }
  }
});

it("rejects identical alias and versioned files from an older release", () => {
  const stale = manifest.bootstrap["1.0.0"];
  const results = [stale, stale].map((actual) =>
    evaluateIntegrity(manifest, "bootstrap", "1.1.0", actual),
  );
  expect(results).toEqual([
    { status: "mismatch", expected: current },
    { status: "mismatch", expected: current },
  ]);
});

it("reports missing bytes independently of reference availability", () => {
  expect(evaluateIntegrity(manifest, "bootstrap", "1.1.0", null)).toEqual({
    status: "unavailable",
    expected: current,
  });
  expect(evaluateIntegrity(null, "bootstrap", "1.1.0", null)).toEqual({
    status: "unavailable",
    expected: null,
  });
});

function expectUnverified(input: unknown) {
  expect(evaluateIntegrity(input, "bootstrap", "1.1.0", current)).toEqual({
    status: "unverified",
    expected: null,
  });
}

it("requires the complete exact manifest even for unrelated entries", () => {
  for (const input of [
    null,
    undefined,
    "invalid",
    [],
    { bootstrap: manifest.bootstrap },
    { ...manifest, legacy: { "1.0.0": current } },
    { ...manifest, [Symbol()]: true },
    { ...manifest, legacy: { ...manifest.legacy, "1.2.0": current } },
    Object.assign(Object.create({ bootstrap: manifest.bootstrap }), {
      legacy: manifest.legacy,
    }),
    {
      ...manifest,
      bootstrap: Object.assign(Object.create({ "1.1.0": current }), {
        "1.0.0": current,
      }),
    },
  ])
    expectUnverified(input);
  for (const hash of [
    null,
    1,
    current.toUpperCase(),
    current.slice(1),
    current + "0",
    "g".repeat(64),
  ]) {
    expectUnverified({
      ...manifest,
      legacy: { ...manifest.legacy, "1.0.0": hash },
    });
  }
});

it("never invokes component or release getters", () => {
  const get = vi.fn();
  expectUnverified(
    Object.defineProperty({ ...manifest }, "bootstrap", { get }),
  );
  expectUnverified({
    ...manifest,
    bootstrap: Object.defineProperty({ ...manifest.bootstrap }, "1.1.0", {
      get,
    }),
  });
  expect(get).not.toHaveBeenCalled();
});

it("fails closed when inspection throws", () => {
  const { proxy, revoke } = Proxy.revocable(manifest, {});
  revoke();
  expectUnverified(proxy);
});
