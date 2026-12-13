const components = ["bootstrap", "legacy"] as const;
const versions = ["1.0.0", "1.1.0"] as const;
type Component = (typeof components)[number];
type Version = (typeof versions)[number];

function isPair(value: unknown): value is object {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return false;
  const prototype = Object.getPrototypeOf(value);
  return (
    (prototype === Object.prototype || prototype === null) &&
    Reflect.ownKeys(value).length === 2
  );
}

function ownValue(record: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(record, key);
  return descriptor && Object.hasOwn(descriptor, "value")
    ? descriptor.value
    : undefined;
}

function reference(
  manifest: unknown,
  component: Component,
  version: Version,
): string | null {
  try {
    if (!isPair(manifest)) return null;
    let expected: string | null = null;
    for (const name of components) {
      const entries = ownValue(manifest, name);
      if (!isPair(entries)) return null;
      for (const release of versions) {
        const hash = ownValue(entries, release);
        if (typeof hash !== "string" || !/^[0-9a-f]{64}$/.test(hash))
          return null;
        if (name === component && release === version) expected = hash;
      }
    }
    return expected;
  } catch {
    // A proxy can reject inspection of its own properties.
    return null;
  }
}

export function evaluateIntegrity(
  manifest: unknown,
  component: Component,
  version: Version,
  actual: string | null,
): {
  status: "unavailable" | "unverified" | "mismatch" | "verified";
  expected: string | null;
} {
  const expected = reference(manifest, component, version);
  if (actual === null) return { status: "unavailable", expected };
  if (expected === null) return { status: "unverified", expected };
  return { status: actual === expected ? "verified" : "mismatch", expected };
}
