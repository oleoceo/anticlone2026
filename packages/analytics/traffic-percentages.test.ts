import { expect, it } from "vitest";
import { classifyTraffic } from "./traffic.js";
import { parsePercentages, percentageFor } from "./percentages.js";

it("T5 • a categoria medida seleciona a configuração de cada ação sem converter ausência em tráfego direto", () => {
  const config = parsePercentages({
    page: { paid: 0, organic: 20, referral: 40, unknown: 60 },
    conversion: { paid: 100, organic: 80, referral: 50, unknown: 10 },
  });
  function lookup(signals: unknown) {
    const { category } = classifyTraffic(signals);
    return [
      percentageFor(config, "page", category),
      percentageFor(config, "conversion", category),
    ];
  }

  expect(lookup(null)).toEqual([null, null]);
  expect(lookup([])).toEqual([60, 10]);
  expect(lookup([{ kind: "platform", platform: "meta" }])).toEqual([60, 10]);
  expect(lookup([{ kind: "paid" }, { kind: "organic" }])).toEqual([60, 10]);
  expect(lookup([{ kind: "paid", platform: "google" }])).toEqual([0, 100]);
  expect(lookup([{ kind: "organic" }])).toEqual([20, 80]);
  expect(lookup([{ kind: "referral" }])).toEqual([40, 50]);
});
