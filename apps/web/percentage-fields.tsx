import type { Percentages } from "../../packages/analytics/percentages.js";

type Action = keyof Percentages;
type Category = keyof Percentages["page"];

const STEPS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;

const ACTIONS: readonly { key: Action; prefix: string; legend: string }[] = [
  { key: "page", prefix: "Página", legend: "Tráfego da página" },
  {
    key: "conversion",
    prefix: "CTA",
    legend: "Tráfego do CTA",
  },
];

const CATEGORIES: readonly { key: Category; label: string }[] = [
  { key: "paid", label: "Pago" },
  { key: "organic", label: "Orgânico" },
  { key: "referral", label: "Referência" },
  { key: "unknown", label: "Direto ou desconhecido" },
];

function parseStep(raw: string): number | null {
  const parsed = Number(raw);
  return Number.isInteger(parsed) &&
    parsed >= 0 &&
    parsed <= 100 &&
    parsed % 10 === 0
    ? parsed
    : null;
}

export function PercentageFields({
  only,
  value,
  onChange,
  disabled,
}: {
  only: Action;
  value: Percentages;
  onChange: (next: Percentages) => void;
  disabled: boolean;
}) {
  function update(action: Action, category: Category, raw: string) {
    if (disabled) return;
    const next = parseStep(raw);
    if (next === null) return;
    onChange({
      page: { ...value.page },
      conversion: { ...value.conversion },
      [action]: {
        ...value[action],
        [category]: next,
      },
    });
  }

  return (
    <>
      {ACTIONS.filter((a) => a.key === only).map((action) => (
        <fieldset key={action.key} disabled={disabled}>
          <legend>{action.legend}</legend>
          <div className="range">
            {CATEGORIES.map((category) => (
              <label key={category.key}>
                {category.label}
                <select
                  aria-label={action.prefix + " · " + category.label}
                  disabled={disabled}
                  value={String(value[action.key][category.key])}
                  onChange={(event) => {
                    update(action.key, category.key, event.target.value);
                  }}
                >
                  {STEPS.map((step) => (
                    <option key={step} value={String(step)}>
                      {step === 0 ? "Não incluir" : step + "%"}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </>
  );
}
