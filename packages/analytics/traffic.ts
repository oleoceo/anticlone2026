const categories = ["paid", "organic", "referral"] as const;
const platforms = ["meta", "google", "tiktok", "bing", "other"] as const;

type Category = (typeof categories)[number];
type Platform = (typeof platforms)[number];

export type TrafficAttribution =
  | { category: "unavailable"; platform: null; reason: "unavailable" }
  | { category: "unknown"; platform: null; reason: "insufficient" | "conflict" }
  | { category: Category; platform: Platform | null; reason: "attributed" };

function invalid(): never {
  throw new TypeError("Sinal de tráfego inválido.");
}

// Somente dados JSON normalizados. Nunca propagar valores de entrada nos erros.
function field(record: object, name: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(record, name);
  if (!descriptor?.enumerable || !("value" in descriptor)) invalid();
  return descriptor.value;
}

// Um conjunto por observação sintética. Ausência de medição difere de
// uma observação medida sem sinais suficientes para atribuição.
export function classifyTraffic(input: unknown): TrafficAttribution {
  if (input === null)
    return { category: "unavailable", platform: null, reason: "unavailable" };
  if (
    !Array.isArray(input) ||
    Reflect.ownKeys(input).length !== input.length + 1
  )
    invalid();

  const kinds = new Set<Category>();
  const sources = new Set<Platform>();
  for (let index = 0; index < input.length; index++) {
    const signal = field(input, String(index));
    if (!signal || typeof signal !== "object" || Array.isArray(signal))
      invalid();
    const prototype = Object.getPrototypeOf(signal);
    if (prototype !== Object.prototype && prototype !== null) invalid();
    if (
      Reflect.ownKeys(signal).some(
        (key) => key !== "kind" && key !== "platform",
      )
    )
      invalid();

    const kind = field(signal, "kind");
    if (kind !== "platform") {
      const category = categories.find((value) => value === kind);
      if (!category) invalid();
      kinds.add(category);
    }
    if (kind === "platform" || Object.hasOwn(signal, "platform")) {
      const raw = field(signal, "platform");
      const platform = platforms.find((value) => value === raw);
      if (!platform) invalid();
      sources.add(platform);
    }
  }

  if (kinds.size !== 1)
    return {
      category: "unknown",
      platform: null,
      reason: kinds.size ? "conflict" : "insufficient",
    };
  return {
    category: [...kinds][0],
    platform: sources.size === 1 ? [...sources][0] : null,
    reason: "attributed",
  };
}
