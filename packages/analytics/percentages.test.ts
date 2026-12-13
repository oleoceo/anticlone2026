import { describe, expect, it } from "vitest";
import { parsePercentages, percentageFor } from "./percentages.js";

function fixture() {
  return {
    page: { paid: 0, organic: 10, referral: 20, unknown: 30 },
    conversion: { paid: 100, organic: 90, referral: 80, unknown: 70 },
  };
}

describe("T5 • percentuais independentes por ação e categoria", () => {
  it.each([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100])(
    "aceita %i em todas as células, inclusive nos limites",
    (value) => {
      const row = {
        paid: value,
        organic: value,
        referral: value,
        unknown: value,
      };
      const input = { page: { ...row }, conversion: { ...row } };
      expect(parsePercentages(input)).toStrictEqual({
        page: row,
        conversion: row,
      });
    },
  );

  it("consulta cada célula sem misturar ações nem categorias", () => {
    const config = parsePercentages(fixture());
    const expected = fixture();
    for (const action of ["page", "conversion"] as const) {
      for (const category of [
        "paid",
        "organic",
        "referral",
        "unknown",
      ] as const) {
        expect(percentageFor(config, action, category)).toBe(
          expected[action][category],
        );
      }
    }
  });

  it("distingue ausência de medição, categoria desconhecida e percentual zero", () => {
    const config = parsePercentages(fixture());
    expect(percentageFor(config, "page", "unavailable")).toBeNull();
    expect(percentageFor(config, "conversion", "unavailable")).toBeNull();
    expect(percentageFor(config, "page", "unknown")).toBe(30);
    expect(percentageFor(config, "conversion", "unknown")).toBe(70);
    expect(percentageFor(config, "page", "paid")).toBe(0);
  });

  it("congela somente a cópia e preserva a configuração após alterações na entrada", () => {
    const input = fixture();
    const config = parsePercentages(input);
    expect(config).not.toBe(input);
    expect(Object.isFrozen(config)).toBe(true);
    for (const action of ["page", "conversion"] as const) {
      expect(config[action]).not.toBe(input[action]);
      expect(Object.isFrozen(config[action])).toBe(true);
    }
    input.page.paid = 60;
    input.conversion.unknown = 50;
    input.page = { ...input.page, organic: 40 };
    expect(config).toStrictEqual(fixture());
    const updated = parsePercentages(input);
    expect(updated).toStrictEqual(input);
    expect(percentageFor(config, "page", "paid")).toBe(0);
    expect(percentageFor(updated, "page", "paid")).toBe(60);
    expect(percentageFor(config, "conversion", "unknown")).toBe(70);
    expect(percentageFor(updated, "conversion", "unknown")).toBe(50);
  });
});
