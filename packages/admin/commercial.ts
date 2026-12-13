function parseHundredths(input: unknown, maximum: number): number | null {
  if (typeof input !== "string") throw new TypeError("Esperada uma string");
  const value = input.trim();
  if (value === "") return null;

  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(value);
  if (!match) throw new TypeError("Formato decimal inválido");

  const [, whole, fraction = ""] = match;
  const hundredths = Number(whole + fraction.padEnd(2, "0"));
  if (hundredths > maximum) throw new TypeError("Valor acima do limite");
  return hundredths;
}

export function parseCommercial(
  ticket: unknown,
  conversion: unknown,
): { ticketCents: number | null; conversionBps: number | null } {
  return {
    ticketCents: parseHundredths(ticket, 999_999_999),
    conversionBps: parseHundredths(conversion, 10_000),
  };
}

export function formatHundredths(value: number | null): string {
  if (value === null) return "";
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError("Esperado um inteiro não negativo");
  }
  const digits = String(value).padStart(3, "0");
  return `${digits.slice(0, -2)},${digits.slice(-2)}`;
}
