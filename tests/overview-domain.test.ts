import { expect, test } from "vitest";
import { parseOverviewDomain } from "../apps/admin/overview-domain.js";

test("T4 • distingue domínio ausente de valor inválido", () => {
  expect(parseOverviewDomain(undefined)).toBeUndefined();
  for (const value of [
    null,
    false,
    127,
    {},
    [],
    ["copy.test"],
    ["a.test", "b.test"],
    { toString: () => "copy.test" },
    Symbol(),
  ]) {
    expect(parseOverviewDomain(value)).toBeNull();
  }
});

test.each([
  ["A", "a"],
  ["127.0.0.1", "127.0.0.1"],
  [" \t\n\v\f\rLoJa-2.CoPy.TEST\r\f\v\n\t ", "loja-2.copy.test"],
  ["9.a--B.0", "9.a--b.0"],
])("T4 • normaliza hostname ASCII %j", (input, expected) => {
  expect(parseOverviewDomain(input)).toBe(expected);
});

test("T4 • limites de 63 caracteres por label e 253 por hostname", () => {
  const part = "a".repeat(63);
  const host = [part, part, part, "b".repeat(61)].join(".");
  expect(parseOverviewDomain(" " + host + " ")).toBe(host);
  expect(parseOverviewDomain(host + "b")).toBeNull();
  expect(parseOverviewDomain(part + "a.test")).toBeNull();
});

test.each([
  "",
  " \t\n",
  ".",
  ".test",
  "a..test",
  "copy.test.",
  "-a.test",
  "a-.test",
  "a.-b.test",
  "a.b-.test",
  "a_b.test",
  "copy.test:80",
  "127.0.0.1:8080",
  "https://copy.test",
  "//copy.test",
  "copy.test/vendas",
  "copy.test\\path",
  "copy.test?q=a",
  "copy.test#b",
  "user@copy.test",
  "*.test",
  "a*.test",
  "a b.test",
  "a\tb.test",
  "a\nb.test",
  "a\0.test",
  "cópia.test",
  "K.test",
  "\u00a0copy.test",
  "copy.test\u2003",
  "copy。test",
])("T4 • rejeita domínio inválido %j", (input) => {
  expect(parseOverviewDomain(input)).toBeNull();
});
