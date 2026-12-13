import { expect, it } from "vitest";
import { initialMessage } from "../../apps/worker/message.js";

const input = {
  project: "Loja de teste",
  originalOrigin: "https://loja.test",
  hostname: "copia.test",
  observedAt: new Date("2026-01-02T22:30:00-03:00"),
  incidentId: "inc-42",
};

it("formata o alerta de cópia com a primeira observação em UTC", () => {
  expect(initialMessage(input)).toBe(
    [
      "Cópia detectada no laboratório.",
      "",
      "Projeto: Loja de teste",
      "Endereço original: https://loja.test",
      "Domínio identificado: copia.test",
      "Primeira observação: 2026-01-03T01:30:00.000Z",
      "Identificação do incidente: inc-42",
    ].join("\n"),
  );
});

it("indica quando a data da primeira observação está ausente", () => {
  expect(initialMessage({ ...input, observedAt: null })).toContain(
    "Primeira observação: indisponível\n",
  );
});

it("mantém cada campo em uma linha", () => {
  const message = initialMessage({
    ...input,
    project: "Loja\r\nde\n\nteste",
    originalOrigin: "https://loja.test\rextra",
    hostname: "copia.test\nextra",
    incidentId: "inc-42\u2028extra\u2029final",
  });
  expect(message.split("\n").slice(2)).toEqual([
    "Projeto: Loja de teste",
    "Endereço original: https://loja.test extra",
    "Domínio identificado: copia.test extra",
    "Primeira observação: 2026-01-03T01:30:00.000Z",
    "Identificação do incidente: inc-42 extra final",
  ]);
});
