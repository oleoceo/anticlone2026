import { describe, expect, it } from "vitest";
import { summarizeLinks } from "./session-links.js";

const runtime = {
  installationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  origin: "http://127.0.0.1:4330",
  source: "runtime",
  authorizedSessionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
} as const;
const legacy = { ...runtime, source: "legacy" } as const;
const unlinked = { ...runtime, authorizedSessionId: null };
const otherId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

describe("T5 • vínculos de sessão autorizados em evidências sintéticas", () => {
  it("retorna ambas as contagens zeradas para uma janela vazia", () => {
    expect(summarizeLinks([])).toStrictEqual({
      linkedSessions: 0,
      unlinkedEvidence: 0,
    });
  });

  it("agrupa a mesma sessão entre fontes e em novos eventos da mesma fonte", () => {
    const evidence = [runtime, legacy, { ...runtime }, { ...legacy }] as const;
    expect(summarizeLinks(evidence)).toStrictEqual({
      linkedSessions: 1,
      unlinkedEvidence: 0,
    });
  });

  it("conta cada evidência sem vínculo, mesmo quando os contextos coincidem", () => {
    expect(
      summarizeLinks([
        unlinked,
        { ...unlinked },
        { ...legacy, authorizedSessionId: null },
      ]),
    ).toStrictEqual({ linkedSessions: 0, unlinkedEvidence: 3 });
  });

  it.each([
    ["instalação", { ...runtime, installationId: otherId }],
    ["origem", { ...runtime, origin: "http://127.0.0.1:4331" }],
    ["sessão", { ...runtime, authorizedSessionId: otherId }],
  ] as const)("separa sessões quando muda apenas a %s", (_, other) => {
    expect(summarizeLinks([runtime, other])).toStrictEqual({
      linkedSessions: 2,
      unlinkedEvidence: 0,
    });
  });

  it("considera equivalentes as grafias dos UUIDs de instalação e sessão", () => {
    expect(
      summarizeLinks([
        runtime,
        { ...runtime, installationId: runtime.installationId.toUpperCase() },
        {
          ...legacy,
          authorizedSessionId: runtime.authorizedSessionId.toUpperCase(),
        },
      ]),
    ).toStrictEqual({ linkedSessions: 1, unlinkedEvidence: 0 });
  });

  it("preserva as contagens em ordens distintas sem atribuir vínculos ausentes", () => {
    const evidence = Object.freeze([
      unlinked,
      legacy,
      { ...runtime, authorizedSessionId: otherId },
      { ...legacy, authorizedSessionId: null },
      runtime,
    ]);
    const expected = { linkedSessions: 2, unlinkedEvidence: 2 };
    expect(summarizeLinks(evidence)).toStrictEqual(expected);
    expect(summarizeLinks([...evidence].reverse())).toStrictEqual(expected);
  });
});

it.each([
  { origin: "http://127.0.0.1:80" },
  { origin: "http://127.0.0.1:65536" },
  { origin: "http://127.0.0.1:4330/vendas" },
  { origin: "https://outside.test" },
  { authorizedSessionId: "" },
  { installationId: "" },
])("T5 • rejeita contexto ou vínculo inválido %o", (invalid) => {
  expect(() => summarizeLinks([runtime, { ...legacy, ...invalid }])).toThrow(
    TypeError,
  );
});

it.each([null, undefined, ""])(
  "T5 • origem %s só admite evidência sem vínculo",
  (origin) => {
    expect(summarizeLinks([{ ...unlinked, origin }, runtime])).toStrictEqual({
      linkedSessions: 1,
      unlinkedEvidence: 1,
    });
    expect(() => summarizeLinks([{ ...runtime, origin }])).toThrow(TypeError);
  },
);
