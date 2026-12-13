import { describe, expect, it } from "vitest";
import { formatHundredths, parseCommercial } from "./commercial.js";

describe("parseCommercial", () => {
  it.each([
    ["  ", "0", null, 0],
    ["0,00", "", 0, null],
    [" 001,2 ", " 0.1 ", 120, 10],
    ["1.15", "0,29", 115, 29],
    ["0,01", "99.99", 1, 9_999],
    ["9999999,99", "100.00", 999_999_999, 10_000],
  ] as const)(
    "converte %j e %j",
    (ticket, conversion, ticketCents, conversionBps) => {
      expect(parseCommercial(ticket, conversion)).toEqual({
        ticketCents,
        conversionBps,
      });
    },
  );

  it("rejeita um centésimo acima de cada limite", () => {
    expect(() => parseCommercial("10000000", "")).toThrow(TypeError);
    expect(() => parseCommercial("", "100,01")).toThrow(TypeError);
  });

  it.each([
    null,
    undefined,
    0,
    false,
    {},
    ["1"],
    "-1",
    "+1",
    ".5",
    "1,",
    "1.000",
    "0,001",
    "1.000,00",
    "1,000.00",
    "1 0",
    "1e1",
    "NaN",
    "Infinity",
    "5%",
  ])("rejeita %j nos dois campos", (value) => {
    expect(() => parseCommercial(value, "")).toThrow(TypeError);
    expect(() => parseCommercial("", value)).toThrow(TypeError);
  });
});

describe("formatHundredths", () => {
  it.each([
    [null, ""],
    [0, "0,00"],
    [1, "0,01"],
    [10, "0,10"],
    [115, "1,15"],
    [10_000, "100,00"],
    [999_999_999, "9999999,99"],
  ] as const)("formata %j", (value, expected) => {
    expect(formatHundredths(value)).toBe(expected);
  });

  it.each([-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    "rejeita %j",
    (value) => expect(() => formatHundredths(value)).toThrow(TypeError),
  );
});
