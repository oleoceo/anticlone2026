function isUtcDate(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) ||
    value.startsWith("0000")
  )
    return false;

  // A conversão de volta detecta dias que o Date normaliza para o mês seguinte.
  const date = new Date(value + "T00:00:00Z");
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

export function parseOverviewPeriod(
  input: unknown,
): number | { from: string; to: string } | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;

  const fields = Object.getOwnPropertyDescriptors(input);
  for (const key of Reflect.ownKeys(fields)) {
    if (key !== "days" && key !== "from" && key !== "to" && key !== "project")
      return null;
    if (typeof fields[key].value !== "string") return null;
  }

  const days = fields.days?.value;
  if (days !== undefined) {
    if (fields.from || fields.to) return null;
    return days === "7" || days === "30" || days === "90" ? Number(days) : null;
  }

  const from = fields.from?.value;
  const to = fields.to?.value;
  if (!isUtcDate(from) || !isUtcDate(to) || from > to) return null;
  return { from, to };
}
