import { useId } from "react";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

function validDate(value: string) {
  if (!isoDate.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(value + "T00:00:00Z");
  return (
    year > 0 &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function CustomPeriod({
  from,
  to,
  disabled,
  onChange,
}: {
  from: string;
  to: string;
  disabled: boolean;
  onChange: (from: string, to: string) => void;
}) {
  const hintId = useId();
  const hasFrom = validDate(from);
  const hasTo = validDate(to);
  const invalidOrder = hasFrom && hasTo && from > to;

  return (
    <fieldset disabled={disabled}>
      <legend>Período personalizado (UTC)</legend>
      <div className="range">
        <label>
          Início UTC
          <input
            type="date"
            name="from"
            required
            disabled={disabled}
            value={from}
            min="0001-01-01"
            max={hasTo ? to : "9999-12-31"}
            aria-describedby={hintId}
            aria-invalid={invalidOrder || undefined}
            onChange={(event) => {
              if (!disabled) onChange(event.target.value, to);
            }}
          />
        </label>
        <label>
          Fim UTC
          <input
            type="date"
            name="to"
            required
            disabled={disabled}
            value={to}
            min={hasFrom ? from : "0001-01-01"}
            max="9999-12-31"
            aria-describedby={hintId}
            aria-invalid={invalidOrder || undefined}
            onChange={(event) => {
              if (!disabled) onChange(from, event.target.value);
            }}
          />
        </label>
      </div>
      <p
        id={hintId}
        className={invalidOrder ? "warning" : undefined}
        role={invalidOrder ? "alert" : undefined}
      >
        {invalidOrder
          ? "Início UTC deve ser anterior ou igual a Fim UTC."
          : "O período inclui os dois dias selecionados em UTC."}
      </p>
    </fieldset>
  );
}
