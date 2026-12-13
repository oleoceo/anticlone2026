import { describe, expect, it } from "vitest";
import { parsePercentages } from "./percentages.js";
import { selectTrafficShare } from "./traffic-selection.js";

const context = Object.freeze({
  projectId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  installationId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  origin: "http://127.0.0.1:4330",
  authorizedSessionId: "cccccccc-cccc-4ccc-8ccc-000000001659",
});

function uniform(value: number) {
  const rates = {
    paid: value,
    organic: value,
    referral: value,
    unknown: value,
  };
  return parsePercentages({ page: { ...rates }, conversion: { ...rates } });
}

const half = uniform(50);
// Vetores fixos da seleção v1 para página/pago. Só o UUID da sessão muda.
const at49 = context;
const at50 = {
  ...context,
  authorizedSessionId: "cccccccc-cccc-4ccc-8ccc-000000000011",
};
const included = { selected: true, percentage: 50, reason: "included" };
const excluded = { selected: false, percentage: 50, reason: "excluded" };

describe("T5 • seleção percentual por sessão autorizada", () => {
  it("rejeita escopo malformado sem avaliar getters", () => {
    let reads = 0;
    const accessor = Object.defineProperty({}, "projectId", {
      enumerable: true,
      get() {
        reads++;
        return context.projectId;
      },
    });
    expect(() =>
      selectTrafficShare(half, accessor as never, "page", "paid"),
    ).toThrow(TypeError);
    expect(reads).toBe(0);
    expect(() =>
      selectTrafficShare(
        half,
        { ...context, origin: "http://127.0.0.1:80" },
        "page",
        "paid",
      ),
    ).toThrow(TypeError);
    expect(() =>
      selectTrafficShare(
        half,
        { ...context, projectId: "bad" },
        "page",
        "paid",
      ),
    ).toThrow(TypeError);
  });

  it("inclui a posição 49 e exclui a posição 50 no limiar de 50%", () => {
    expect(selectTrafficShare(half, at49, "page", "paid")).toStrictEqual(
      included,
    );
    expect(selectTrafficShare(half, at50, "page", "paid")).toStrictEqual(
      excluded,
    );
  });

  it("compartilha a decisão entre Runtime e Legacy em qualquer ordem", () => {
    const runtime = { source: "runtime", context: at49 };
    const legacy = { source: "legacy", context: { ...at49 } };
    for (const event of [runtime, legacy, legacy, runtime]) {
      expect(
        selectTrafficShare(half, event.context, "page", "paid"),
        event.source,
      ).toStrictEqual(included);
    }
  });

  it("normaliza a caixa de cada UUID antes da seleção", () => {
    for (const session of [at49, at50]) {
      const expected = selectTrafficShare(half, session, "page", "paid");
      for (const field of [
        "projectId",
        "installationId",
        "authorizedSessionId",
      ] as const) {
        const upper = { ...session, [field]: session[field].toUpperCase() };
        expect(selectTrafficShare(half, upper, "page", "paid")).toStrictEqual(
          expected,
        );
      }
    }
  });

  it("isola projeto, instalação, origem, sessão, ação e categoria com percentuais iguais", () => {
    const other = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    expect(selectTrafficShare(half, at49, "page", "paid")).toStrictEqual(
      included,
    );
    // Nestes vetores cada alteração isolada leva a uma posição >= 50.
    for (const change of [
      { projectId: other },
      { installationId: other },
      { origin: "http://127.0.0.1:4331" },
      { authorizedSessionId: at50.authorizedSessionId },
    ]) {
      expect(
        selectTrafficShare(half, { ...at49, ...change }, "page", "paid"),
      ).toStrictEqual(excluded);
    }
    expect(selectTrafficShare(half, at49, "conversion", "paid")).toStrictEqual(
      excluded,
    );
    expect(selectTrafficShare(half, at49, "page", "organic")).toStrictEqual(
      excluded,
    );
  });

  it("distingue a célula desativada da inclusão total na outra ação", () => {
    const config = parsePercentages({
      page: uniform(0).page,
      conversion: uniform(100).conversion,
    });
    expect(
      selectTrafficShare(config, context, "page", "unknown"),
    ).toStrictEqual({ selected: false, percentage: 0, reason: "disabled" });
    expect(
      selectTrafficShare(config, context, "conversion", "unknown"),
    ).toStrictEqual({ selected: true, percentage: 100, reason: "included" });
  });

  it("não usa desconhecido para medição ausente nem decide sem vínculo", () => {
    const config = uniform(100);
    expect(
      selectTrafficShare(config, context, "page", "unavailable"),
    ).toStrictEqual({
      selected: null,
      percentage: null,
      reason: "unavailable",
    });
    expect(
      selectTrafficShare(
        config,
        { ...context, authorizedSessionId: null },
        "page",
        "paid",
      ),
    ).toStrictEqual({ selected: null, percentage: null, reason: "unlinked" });
  });

  it("mantém a posição ao mudar outras células e inclui sem regressão ao ampliar a faixa", () => {
    // A revisão pertence à persistência. O seletor recebe só a matriz de cada versão.
    for (const [session, position] of [
      [at49, 49],
      [at50, 50],
    ] as const) {
      for (let percentage = 0; percentage <= 100; percentage += 10) {
        const revised = parsePercentages({
          page: { ...half.page, paid: percentage },
          conversion: uniform(100 - percentage).conversion,
        });
        const selected = position < percentage;
        const expected = {
          selected,
          percentage,
          reason:
            percentage === 0 ? "disabled" : selected ? "included" : "excluded",
        };
        for (const config of [uniform(percentage), revised]) {
          expect(
            selectTrafficShare(config, session, "page", "paid"),
          ).toStrictEqual(expected);
        }
      }
    }
  });
});
