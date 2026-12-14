import { useId } from "react";

export type IncidentTrafficFilter =
  "" | "paid" | "organic" | "referral" | "unknown" | "unavailable";

export type IncidentFilterValues = {
  status: "all" | "active" | "closed";
  traffic: IncidentTrafficFilter;
  domain: string;
  from: string;
  to: string;
};

const TRAFFIC_OPTIONS: readonly {
  value: Exclude<IncidentTrafficFilter, "">;
  label: string;
}[] = [
  { value: "paid", label: "Pago" },
  { value: "organic", label: "Orgânico" },
  { value: "referral", label: "Referência" },
  { value: "unknown", label: "Direto ou desconhecido" },
  { value: "unavailable", label: "Indisponível" },
];

const MIN_DATE = "0001-01-01";
const MAX_DATE = "9999-12-31";
const isoDate = /^\d{4}-\d{2}-\d{2}$/;

function validDate(input: string) {
  if (!isoDate.test(input)) return false;
  const [year, month, day] = input.split("-").map(Number);
  if (year < 1 || year > 9999) return false;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function parseStatus(input: string): IncidentFilterValues["status"] {
  if (input === "active" || input === "closed") return input;
  return "all";
}

function parseTraffic(input: string): IncidentTrafficFilter {
  return TRAFFIC_OPTIONS.find((option) => option.value === input)?.value ?? "";
}

export function IncidentFilters({
  value,
  onChange,
  onReset,
  disabled,
}: {
  onReset?: () => void;
  value: IncidentFilterValues;
  onChange: (next: IncidentFilterValues) => void;
  disabled: boolean;
}) {
  const hintId = useId();
  const trafficHintId = useId();
  const hasFrom = validDate(value.from);
  const hasTo = validDate(value.to);
  const hasRange = value.from !== "" || value.to !== "";
  const partialRange = (value.from !== "") !== (value.to !== "");
  const invalidOrder = hasFrom && hasTo && value.from > value.to;

  return (
    <fieldset disabled={disabled}>
      <legend>Filtros de incidentes</legend>
      <div className="range">
        <label>
          Status do incidente
          <select
            name="status"
            disabled={disabled}
            value={value.status}
            onChange={(event) => {
              if (!disabled) {
                onChange({ ...value, status: parseStatus(event.target.value) });
              }
            }}
          >
            <option value="all">Todos</option>
            <option value="active">Ativos</option>
            <option value="closed">Encerrados</option>
          </select>
        </label>
        <label>
          Tráfego avaliado
          <select
            name="traffic"
            disabled={disabled}
            value={value.traffic}
            aria-describedby={trafficHintId}
            onChange={(event) => {
              if (!disabled) {
                onChange({
                  ...value,
                  traffic: parseTraffic(event.target.value),
                });
              }
            }}
          >
            <option value="">Todos</option>
            {TRAFFIC_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Domínio do incidente
          <input
            type="text"
            name="domain"
            disabled={disabled}
            value={value.domain}
            maxLength={253}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="ex.: copia.test"
            onChange={(event) => {
              if (!disabled) {
                onChange({ ...value, domain: event.target.value });
              }
            }}
          />
        </label>
        <label>
          Início UTC
          <input
            type="date"
            name="from"
            disabled={disabled}
            required={hasRange}
            value={value.from}
            min={MIN_DATE}
            max={hasTo ? value.to : MAX_DATE}
            aria-describedby={hintId}
            aria-invalid={invalidOrder || undefined}
            onChange={(event) => {
              if (!disabled) {
                onChange({ ...value, from: event.target.value });
              }
            }}
          />
        </label>
        <label>
          Fim UTC
          <input
            type="date"
            name="to"
            disabled={disabled}
            required={hasRange}
            value={value.to}
            min={hasFrom ? value.from : MIN_DATE}
            max={MAX_DATE}
            aria-describedby={hintId}
            aria-invalid={invalidOrder || undefined}
            onChange={(event) => {
              if (!disabled) {
                onChange({ ...value, to: event.target.value });
              }
            }}
          />
        </label>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            if (!disabled) {
              onReset?.();
              onChange({
                status: "all",
                traffic: "",
                domain: "",
                from: "",
                to: "",
              });
            }
          }}
        >
          Limpar filtros
        </button>
      </div>
      <p
        id={hintId}
        className={invalidOrder || partialRange ? "warning" : undefined}
        role={invalidOrder ? "alert" : undefined}
      >
        {invalidOrder
          ? "Início UTC deve ser anterior ou igual a Fim UTC."
          : partialRange
            ? "Preencha Início UTC e Fim UTC juntos, ou deixe ambos vazios."
            : "Filtros opcionais. Datas inclusivas em UTC (0001 a 9999); preencha início e fim juntos."}
      </p>
      <p id={trafficHintId}>
        Tráfego avaliado usa a avaliação sintética em sessão vinculada. Não
        indica causa do incidente nem chegada confirmada.
      </p>
    </fieldset>
  );
}
