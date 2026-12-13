import { useId } from "react";

export function OverviewDomain({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const hintId = useId();
  return (
    <div className="domain-filter">
      <div className="range">
        <label>
          Domínio do incidente
          <input
            type="text"
            name="domain"
            value={value}
            disabled={disabled}
            maxLength={253}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="ex.: copia.test"
            aria-describedby={hintId}
            onChange={(event) => {
              if (!disabled) onChange(event.target.value);
            }}
          />
        </label>
        {value && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              if (!disabled) onChange("");
            }}
          >
            Limpar domínio
          </button>
        )}
      </div>
      <p id={hintId}>
        Opcional. Filtra incidentes pelo domínio exato. Deixe vazio para ver
        todos.
      </p>
    </div>
  );
}
