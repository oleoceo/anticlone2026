import { expect, test } from "vitest";
import { parseOverviewPeriod } from "../apps/admin/overview-period.js";

const project = "00000000-0000-4000-8000-000000000001";
const range = { from: "2024-02-29", to: "2024-03-01" };

test.each(["7", "30", "90"])("T4 • janela móvel de %s dias", (days) => {
  expect(parseOverviewPeriod({ days })).toBe(Number(days));
  expect(parseOverviewPeriod({ project, days })).toBe(Number(days));
});

test("T4 • preserva os limites inclusivos UTC e aceita query sem protótipo", () => {
  const limits = { from: "0001-01-01", to: "9999-12-31" };
  expect(parseOverviewPeriod(limits)).toEqual(limits);
  const query = Object.assign(Object.create(null), range, { project });
  expect(parseOverviewPeriod(query)).toEqual(range);
});

test.each(["0004-02-29", "0099-12-31", "2000-02-29", "2024-02-29"])(
  "T4 • um único dia válido em %s",
  (day) => {
    const period = { from: day, to: day };
    expect(parseOverviewPeriod(period)).toEqual(period);
  },
);

test.each([
  "0000-01-01",
  "10000-01-01",
  "0100-02-29",
  "1900-02-29",
  "2100-02-29",
  "2023-02-29",
  "2024-02-30",
  "2024-04-31",
  "2024-00-01",
  "2024-13-01",
  "2024-01-00",
  "2024-01-32",
  "2024-2-01",
  "2024-02-1",
  " 2024-01-01",
  "2024-01-01T00:00:00Z",
  "2024-01-01\n",
])("T4 • rejeita data inválida %j nos dois limites", (day) => {
  expect(parseOverviewPeriod({ from: day, to: "9999-12-31" })).toBeNull();
  expect(parseOverviewPeriod({ from: "0001-01-01", to: day })).toBeNull();
});

test("T4 • rejeita parâmetros mistos, repetidos, incompletos ou desconhecidos", () => {
  for (const input of [
    null,
    undefined,
    "7",
    7,
    [],
    Object.assign([], range),
    {},
    { project },
    { from: range.from },
    { to: range.to },
    { from: range.to, to: range.from },
    { days: "7", ...range },
    { days: "7", from: range.from },
    { days: "7", to: range.to },
    { days: undefined, ...range },
    { days: 7 },
    { days: "07" },
    { days: "14" },
    { days: "7 " },
    { days: ["7"] },
    { ...range, from: [range.from] },
    { ...range, to: [range.to] },
    { days: "30", project: [project] },
    { ...range, project: null },
    { days: "90", extra: "" },
    { ...range, timezone: "UTC" },
    Object.create(range),
    { ...range, [Symbol()]: true },
  ]) {
    expect(parseOverviewPeriod(input)).toBeNull();
  }
});
