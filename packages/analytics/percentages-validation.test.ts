import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { parsePercentages } from "./percentages.js";

const actions = ["page", "conversion"] as const;
const categories = ["paid", "organic", "referral", "unknown"] as const;

function fixture() {
  return {
    page: { paid: 0, organic: 10, referral: 20, unknown: 30 },
    conversion: { paid: 100, organic: 90, referral: 80, unknown: 70 },
  };
}

function reject(input: unknown) {
  expect(() => parsePercentages(input), inspect(input)).toThrow(TypeError);
}

describe("T5 • validação da configuração de percentuais", () => {
  it("rejeita formatos inválidos na raiz e em cada ação", () => {
    for (const value of [
      undefined,
      null,
      false,
      0,
      "{}",
      [],
      [fixture()],
      {},
      new Date(0),
    ]) {
      reject(value);
      for (const action of actions) reject({ ...fixture(), [action]: value });
    }
    reject(JSON.stringify(fixture()));
    reject(Object.assign([], fixture()));
    reject({ ...fixture(), extra: undefined });
    reject(Object.create(fixture()));
  });

  for (const action of actions) {
    it(`exige a ação própria ${action} e rejeita categorias extras`, () => {
      const input = fixture();
      Reflect.deleteProperty(input, action);
      reject(input);
      reject({
        ...fixture(),
        [action]: { ...fixture()[action], unavailable: 0 },
      });
      reject({ ...fixture(), [action]: Object.assign([], fixture()[action]) });
    });

    for (const category of categories) {
      const cell = action + "." + category;
      it(`rejeita ${cell} ausente ou herdado`, () => {
        const input = fixture();
        Reflect.deleteProperty(input[action], category);
        reject(input);
        reject({
          ...input,
          [action]: Object.assign(
            Object.create({ [category]: 50 }),
            input[action],
          ),
        });
      });

      it(`rejeita valores fora da escala em ${cell}`, () => {
        const invalid: unknown[] = [
          -10,
          -1,
          0.5,
          10.01,
          99.9,
          101,
          110,
          NaN,
          Infinity,
          -Infinity,
          undefined,
          null,
          false,
          true,
          "",
          "0",
          "50",
          "100%",
          [10],
          {},
          10n,
        ];
        for (let n = 1; n < 100; n++) {
          if (n % 10 !== 0) invalid.push(n);
        }
        for (const value of invalid) {
          const input = fixture();
          reject({
            ...input,
            [action]: { ...input[action], [category]: value },
          });
        }
      });
    }
  }

  it("rejeita chaves ocultas, símbolos e campos obrigatórios não enumeráveis", () => {
    for (const level of ["root", ...actions] as const) {
      const hidden = fixture();
      const symbolic = fixture();
      const missing = fixture();
      const target = (input: ReturnType<typeof fixture>) =>
        level === "root" ? input : input[level];
      Object.defineProperty(target(hidden), "extra", { value: 10 });
      Object.defineProperty(target(symbolic), Symbol("extra"), {
        value: 10,
        enumerable: true,
      });
      Object.defineProperty(
        target(missing),
        level === "root" ? "page" : "paid",
        { enumerable: false },
      );
      reject(hidden);
      reject(symbolic);
      reject(missing);
    }
  });

  it("não executa acessores para obter ações ou percentuais", () => {
    let reads = 0;
    for (const action of actions) {
      const input = fixture();
      Object.defineProperty(input, action, {
        enumerable: true,
        get() {
          reads++;
          return fixture()[action];
        },
      });
      reject(input);
      for (const category of categories) {
        const nested = fixture();
        Object.defineProperty(nested[action], category, {
          enumerable: true,
          get() {
            reads++;
            return 50;
          },
        });
        reject(nested);
      }
    }
    expect(reads).toBe(0);
  });
});
