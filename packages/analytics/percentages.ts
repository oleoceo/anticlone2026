import type { TrafficAttribution } from "./traffic.js";

type Category = TrafficAttribution["category"];
type Rates = Readonly<Record<Exclude<Category, "unavailable">, number>>;
export type Percentages = Readonly<{ page: Rates; conversion: Rates }>;

function invalid(): never {
  throw new TypeError("Configuração de percentuais inválida.");
}

// Somente campos próprios de dados JSON. A leitura nunca invoca acessores.
function fields(input: unknown, size: number) {
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
  const proto = Object.getPrototypeOf(input);
  if (
    (proto !== null && proto !== Object.prototype) ||
    Reflect.ownKeys(input).length !== size
  )
    invalid();
  return (key: string): unknown => {
    const field = Object.getOwnPropertyDescriptor(input, key);
    if (!field?.enumerable || !("value" in field)) invalid();
    return field.value;
  };
}

function rates(input: unknown): Rates {
  const get = fields(input, 4);
  function read(key: keyof Rates) {
    const value = get(key);
    if (
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > 100 ||
      value % 10 !== 0
    )
      invalid();
    return value === 0 ? 0 : value;
  }
  return Object.freeze({
    paid: read("paid"),
    organic: read("organic"),
    referral: read("referral"),
    unknown: read("unknown"),
  });
}

export function parsePercentages(input: unknown): Percentages {
  const get = fields(input, 2);
  return Object.freeze({
    page: rates(get("page")),
    conversion: rates(get("conversion")),
  });
}

// Consulta de configuração. Não decide elegibilidade nem executa uma ação.
export function percentageFor(
  config: Percentages,
  action: keyof Percentages,
  category: Category,
): number | null {
  return category === "unavailable" ? null : config[action][category];
}
