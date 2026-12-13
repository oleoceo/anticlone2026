import { describe, expect, it } from "vitest";
import { parseObservation, type Observation } from "./index.js";

const base = {
  schemaVersion: 1,
  eventId: "e75bb508-d674-4135-9d65-14ea23dd76e8",
  installationId: "01900000-0000-7000-8000-000000000001",
  source: "runtime",
  artifactVersion: "1.0.0",
  context: "https",
} satisfies Observation;

describe("parseObservation", () => {
  it("preserves absent fields and returns a separate object", () => {
    const parsed = parseObservation(base);
    expect(parsed).toStrictEqual(base);
    expect(parsed).not.toBe(base);
  });

  it.each([null, "", "http://example.test", "https://sub.example.test:8443"])(
    "preserves origin %j",
    (origin) => {
      const input = { ...base, origin };
      expect(parseObservation(input)).toStrictEqual(input);
    },
  );

  it.each(["http", "https", "file", "srcdoc", "unknown"])(
    "accepts legacy context %s",
    (context) => {
      const input = {
        ...base,
        context,
        source: "legacy",
        artifactVersion: "0.1.2-rc.1+build.007",
        observedAt: "2024-02-29T12:34:56.123Z",
      };
      expect(parseObservation(input)).toStrictEqual(input);
    },
  );

  it("accepts UTC without fractional seconds", () => {
    const input = { ...base, observedAt: "2026-01-01T00:00:00Z" };
    expect(parseObservation(input)).toStrictEqual(input);
  });

  it.each(Object.keys(base))("requires %s", (key) => {
    const input = { ...base };
    Reflect.deleteProperty(input, key);
    expect(() => parseObservation(input)).toThrow(Error);
  });

  it("rejects non-records and inherited fields", () => {
    for (const input of [
      null,
      undefined,
      true,
      1,
      "json",
      [],
      Object.create(base),
    ]) {
      expect(() => parseObservation(input)).toThrow(Error);
    }
  });

  it.each([
    { schemaVersion: "1" },
    { schemaVersion: 2 },
    { projectId: base.eventId },
    { eventId: "bad" },
    { installationId: "01900000-0000-7000-0000-000000000001" },
    { source: "bootstrap" },
    { context: "ftp" },
    { origin: undefined },
    { origin: 1 },
    { observedAt: undefined },
    { observedAt: null },
  ])("rejects invalid fields %j", (patch) => {
    expect(() => parseObservation({ ...base, ...patch })).toThrow(Error);
  });

  it.each(["1.0", "v1.0.0", "01.0.0", "1.0.0-rc.01", "1.0.0+a..b", "1.0.0-"])(
    "rejects version %s",
    (artifactVersion) => {
      expect(() => parseObservation({ ...base, artifactVersion })).toThrow(
        Error,
      );
    },
  );

  it.each([
    "https://example.test/",
    "https://example.test:443",
    "http://EXAMPLE.test",
    "https://example.test/path",
    "https://example.test?q",
    "https://example.test#x",
    "https://user@example.test",
    "file:///tmp",
    "null",
    " ",
  ])("rejects invalid origin %s", (origin) => {
    expect(() => parseObservation({ ...base, origin })).toThrow(Error);
  });

  it.each([
    "2025-02-29T00:00:00Z",
    "2024-01-01T24:00:00Z",
    "2024-01-01",
    "2024-01-01T00:00:00",
    "2024-01-01T00:00:00+01:00",
  ])("rejects invalid timestamp %s", (observedAt) => {
    expect(() => parseObservation({ ...base, observedAt })).toThrow(Error);
  });
});
