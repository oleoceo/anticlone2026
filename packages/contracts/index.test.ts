import { describe, expect, it } from "vitest";
import { displayVersion, parseObservation, type Observation } from "./index.js";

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
      for (const id of [base.eventId, base.installationId]) {
        expect(() =>
          parseObservation({ ...input, sessionId: id.toUpperCase() }),
        ).toThrow();
      }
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

  it("accepts a temporary session UUID only with an HTTP origin", () => {
    const input = {
      ...base,
      context: "http",
      origin: "https://clone.example",
      sessionId: "01900000-0000-4000-8000-000000000001",
    };
    expect(parseObservation(input)).toStrictEqual(input);
    expect(() =>
      parseObservation({
        ...input,
        sessionId: "01900000-0000-3000-8000-000000000001",
      }),
    ).toThrow(Error);
    expect(() =>
      parseObservation({ ...input, context: "file", origin: null }),
    ).toThrow(Error);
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

describe("parseObservation pagePath", () => {
  const lab = {
    ...base,
    context: "http",
    artifactVersion: "1.1.0",
    pagePath: "/vendas",
  } satisfies Observation;

  it.each([
    ["/", 1],
    ["/vendas", 65535],
  ] as const)("preserves %s on port %i", (pagePath, port) => {
    const input = { ...lab, pagePath, origin: `http://127.0.0.1:${port}` };
    expect(parseObservation(input)).toStrictEqual(input);
  });

  it("requires an origin", () => {
    expect(() => parseObservation(lab)).toThrow(Error);
  });

  it.each([
    null,
    "",
    "http://127.0.0.1",
    "http://127.0.0.1:0",
    "http://127.0.0.1:80",
    "http://127.0.0.1:08081",
    "http://127.0.0.1:65536",
    "http://127.1:8081",
    "http://127.0.0.2:8081",
    "http://localhost:8081",
    "http://[::1]:8081",
    "https://127.0.0.1:8081",
    "http://user@127.0.0.1:8081",
    "http://127.0.0.1:8081/",
    "http://127.0.0.1:8081?q",
    "http://127.0.0.1:8081#x",
    "file:///tmp",
  ])("rejects origin %j", (origin) => {
    expect(() => parseObservation({ ...lab, origin })).toThrow(Error);
  });

  const valid = { ...lab, origin: "http://127.0.0.1:8081" };

  it.each(["https", "file", "srcdoc", "unknown"])("rejects %s", (context) => {
    expect(() => parseObservation({ ...valid, context })).toThrow(Error);
  });

  it.each(["1.0.0", "1.1.1", "1.1.0-rc", "1.1.0+lab"])(
    "rejects version %s",
    (artifactVersion) => {
      expect(() => parseObservation({ ...valid, artifactVersion })).toThrow(
        Error,
      );
    },
  );

  it.each([
    undefined,
    null,
    1,
    "",
    "//",
    "/Vendas",
    "/vendas/",
    "/vendas?q",
    "/vendas#x",
    "/%76endas",
    "/vendas%2F",
    "/../vendas",
    "/vendas ",
    "file:///vendas",
    "http://127.0.0.1:8081/vendas",
  ])("rejects path %j", (pagePath) => {
    expect(() => parseObservation({ ...valid, pagePath })).toThrow(Error);
  });
});

it("omite metadados e pré-lançamentos dos relatórios sem alterar a ingestão", () => {
  expect(displayVersion("1.1.0")).toBe("1.1.0");
  for (const artifactVersion of [
    "1.0.0+privado",
    "1.0.0-rc.1",
    "1." + "8".repeat(32) + ".0",
  ]) {
    expect(parseObservation({ ...base, artifactVersion }).artifactVersion).toBe(
      artifactVersion,
    );
    expect(displayVersion(artifactVersion)).toBeNull();
  }
});
