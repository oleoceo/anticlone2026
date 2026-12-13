const label = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;

export function parseOverviewDomain(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") return null;

  if (/[^A-Za-z0-9. \t\n\v\f\r-]/.test(value)) return null;
  const host = value.trim();
  if (host.length < 1 || host.length > 253) return null;
  // Validar antes de converter evita aceitar caracteres como K em lugar de K.
  if (!host.split(".").every((part) => label.test(part))) return null;
  return host.toLowerCase();
}
