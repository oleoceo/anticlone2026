import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { classifyTraffic } from "./traffic.js";

const paid = { kind: "paid", platform: "meta" };
const marker = "sentinela_privada_t5";
const sparse = [paid, { kind: "organic" }];
delete sparse[0];

const invalid: [string, unknown][] = [
  ["entrada ausente", undefined],
  ["texto JSON sem desserializar", JSON.stringify([paid])],
  ["booleano", false],
  ["número", 0],
  ["objeto isolado", paid],
  ["objeto semelhante a uma lista", { 0: paid, length: 1 }],
  ["lista esparsa", sparse],
  ["lacuna final", new Array(1)],
  ["elemento nulo", [null]],
  ["elemento indefinido", [paid, undefined]],
  ["elemento textual", ["paid"]],
  ["lista aninhada", [[paid]]],
  ["objeto vazio", [{}]],
  ["plataforma sem tipo", [{ platform: "google" }]],
  ["tipo herdado", [Object.create(paid)]],
  ["tipo nulo", [{ kind: null }]],
  ["tipo numérico", [{ kind: 1 }]],
  ["tipo com caixa diferente", [{ kind: "Paid" }]],
  ["tipo com espaço", [{ kind: "organic " }]],
  ["categoria de saída como sinal", [{ kind: "unknown" }]],
  ["tipo coercível", [{ kind: ["referral"] }]],
  ["sinal de plataforma sem valor", [{ kind: "platform" }]],
  [
    "plataforma explicitamente indefinida",
    [{ kind: "paid", platform: undefined }],
  ],
  ["plataforma nula", [{ kind: "organic", platform: null }]],
  ["plataforma vazia", [{ kind: "referral", platform: "" }]],
  ["plataforma booleana", [{ kind: "paid", platform: true }]],
  ["plataforma com caixa diferente", [{ kind: "platform", platform: "Meta" }]],
  ["plataforma com espaço", [{ kind: "paid", platform: " google" }]],
  ["plataforma coercível", [{ kind: "platform", platform: ["bing"] }]],
  ["campo extra indefinido", [{ ...paid, extra: undefined }]],
  [
    "campo extra não enumerável",
    [Object.defineProperty({ ...paid }, "extra", { value: marker })],
  ],
  ["campo extra simbólico", [{ ...paid, [Symbol(marker)]: true }]],
  ["campo extra na lista", Object.assign([paid], { extra: marker })],
  [
    "campo extra após conflito",
    [paid, { kind: "organic" }, { kind: "referral", url: marker }],
  ],
  [
    "valor inválido após conflito",
    [paid, { kind: "organic" }, { kind: "platform", platform: marker }],
  ],
];

describe("T5 • validação de sinais sintéticos de tráfego", () => {
  it.each(invalid)("rejeita %s com TypeError", (_, input) => {
    expect(() => classifyTraffic(input)).toThrow(TypeError);
  });

  it("rejeita acessores sem executar código da entrada", () => {
    let reads = 0;
    const accessor = {
      enumerable: true,
      get() {
        reads++;
        return marker;
      },
    };
    for (const input of [
      Object.defineProperty([paid], "0", accessor),
      [Object.defineProperty({}, "kind", accessor)],
      [Object.defineProperty({ kind: "paid" }, "platform", accessor)],
    ]) {
      expect(() => classifyTraffic(input)).toThrow(TypeError);
    }
    expect(reads).toBe(0);
  });

  const privateInputs: [string, unknown][] = [
    ["texto bruto", marker],
    ["tipo desconhecido", [{ kind: marker }]],
    ["plataforma desconhecida", [{ kind: "platform", platform: marker }]],
    ["nome de campo extra", [{ ...paid, [marker]: true }]],
    ["URL bruta", [{ ...paid, url: "https://exemplo.test/?ref=" + marker }]],
    ["identificador bruto", [paid, { kind: "referral", clickId: marker }]],
  ];
  it.each(privateInputs)("não expõe %s no erro", (_, input) => {
    let failure: unknown;
    try {
      classifyTraffic(input);
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(TypeError);
    // Inclui mensagem, pilha, causa e propriedades não enumeráveis.
    expect(inspect(failure, { showHidden: true, depth: null })).not.toContain(
      marker,
    );
  });
});
