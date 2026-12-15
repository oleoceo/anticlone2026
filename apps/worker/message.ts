function singleLine(value: string): string {
  return value.replace(/[\r\n\u0085\u2028\u2029]+/gu, " ").trim();
}

export function initialMessage(input: {
  external?: boolean;
  project: string;
  originalOrigin: string;
  hostname: string;
  observedAt: Date | null;
  incidentId: string;
}): string {
  return [
    input.external
      ? "Incidente registrado pelo AntiClone."
      : "Cópia detectada no laboratório.",
    "",
    `Projeto: ${singleLine(input.project)}`,
    `Endereço original: ${singleLine(input.originalOrigin)}`,
    `Domínio identificado: ${singleLine(input.hostname)}`,
    `Primeira observação: ${input.observedAt?.toISOString() ?? "indisponível"}`,
    `Identificação do incidente: ${singleLine(input.incidentId)}`,
  ].join("\n");
}
