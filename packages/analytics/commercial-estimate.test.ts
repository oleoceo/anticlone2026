import { test, expect } from "vitest";
import { commercialEstimate } from "./commercial-estimate.js";

const offer = {
  category: "paid",
  arrivals: 186,
  ticketCents: 9700,
  conversionBps: 500,
} as const;
test("B14 • exemplo de 186 chegadas a 5% com ticket de R$ 97", () => {
  expect(commercialEstimate([offer], true)).toMatchObject({
    arrivals: 186,
    included: 186,
    sales: 9.3,
    revenueCents: "90210",
    parameters: { ticketCents: 9700, conversionBps: 500 },
  });
});
test("B14 • calcula por projeto, distingue parâmetros ausentes e zero", () => {
  const result = commercialEstimate(
    [
      offer,
      { ...offer, arrivals: 1, ticketCents: 10000, conversionBps: 1000 },
      { ...offer, arrivals: 3, conversionBps: null },
      { ...offer, arrivals: 2, ticketCents: null },
      { ...offer, arrivals: 5, conversionBps: 0 },
    ],
    false,
  );
  expect(result).toMatchObject({
    arrivals: 197,
    included: 192,
    sales: 9.4,
    revenueCents: "91210",
    parameters: null,
  });
  expect(
    commercialEstimate([{ ...offer, ticketCents: 0 }], true).revenueCents,
  ).toBe("0");
});
test("B14 • soma frações de centavo antes de arredondar o total", () => {
  const half = { ...offer, arrivals: 1, ticketCents: 100, conversionBps: 50 };
  const result = commercialEstimate(
    [half, { ...half, category: "organic" }],
    false,
  );
  expect(result.revenueCents).toBe("1");
  expect(result.breakdown.map((row) => row.revenueCents)).toEqual(["1", "1"]);
});
