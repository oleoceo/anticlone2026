import { describe, expect, it } from "vitest";
import { linkedSessionMetrics, sessionMetrics } from "./session-metrics.js";

const zero = { sessions: 0, eligible: 0, mitigated: 0 };
const measured = { sessions: 7, eligible: 3, mitigated: 1 };
const max = Number.MAX_SAFE_INTEGER;

describe("T5 • cobertura das métricas de sessões", () => {
  it.each([0, 2, max])(
    "mantém as métricas desconhecidas sem medição e com %i evidências sem vínculo",
    (unlinkedEvidence) => {
      expect(sessionMetrics(unlinkedEvidence, null)).toStrictEqual({
        coverage: "unavailable",
        unlinkedEvidence,
        sessions: null,
        eligible: null,
        mitigated: null,
        mitigationRate: null,
      });
    },
  );

  it.each([zero, measured])(
    "preserva as contagens parciais e omite a taxa com $sessions sessões medidas",
    (counts) => {
      expect(sessionMetrics(1, counts)).toStrictEqual({
        coverage: "partial",
        unlinkedEvidence: 1,
        ...counts,
        mitigationRate: null,
      });
    },
  );

  it.each([
    [zero, null],
    [{ ...zero, sessions: 4 }, null],
    [{ ...measured, mitigated: 0 }, 0],
    [measured, 1 / 3],
    [{ sessions: max, eligible: max, mitigated: max }, 1],
  ] as const)(
    "calcula a fração sobre as elegíveis na cobertura completa %j",
    (counts, mitigationRate) => {
      expect(sessionMetrics(0, counts)).toStrictEqual({
        coverage: "complete",
        unlinkedEvidence: 0,
        ...counts,
        mitigationRate,
      });
    },
  );

  it.each([-1, 1.5, NaN, Infinity, -Infinity, max + 1])(
    "rejeita %s em cada contagem, inclusive quando a taxa seria omitida",
    (invalid) => {
      expect(() => sessionMetrics(invalid, null)).toThrow(TypeError);
      expect(() => sessionMetrics(invalid, measured)).toThrow(TypeError);
      for (const field of ["sessions", "eligible", "mitigated"] as const) {
        const counts = { ...measured, [field]: invalid };
        expect(() => sessionMetrics(0, counts)).toThrow(TypeError);
        expect(() => sessionMetrics(1, counts)).toThrow(TypeError);
      }
    },
  );

  it.each([
    { sessions: 2, eligible: 3, mitigated: 1 },
    { sessions: 3, eligible: 2, mitigated: 3 },
    { sessions: 1, eligible: 0, mitigated: 1 },
  ])("rejeita contagens incompatíveis %j", (counts) => {
    expect(() => sessionMetrics(0, counts)).toThrow(TypeError);
    expect(() => sessionMetrics(1, counts)).toThrow(TypeError);
  });
});

it.each([
  [0, 0, "unavailable"],
  [3, 0, "unavailable"],
  [0, 2, "complete"],
  [1, 2, "partial"],
] as const)(
  "vínculos ativos com %i evidências sem vínculo e %i sessões não comprovam ações",
  (unlinkedEvidence, sessions, coverage) => {
    expect(linkedSessionMetrics(unlinkedEvidence, sessions)).toStrictEqual({
      unlinkedEvidence,
      coverage,
      sessions: sessions || null,
      eligible: null,
      mitigated: null,
      mitigationRate: null,
    });
  },
);
