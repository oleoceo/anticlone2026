export type EndpointSelection = {
  mode: "shared" | "individual";
  runtime: "default" | "alternate";
  legacy: "default" | "alternate";
};

type EndpointTarget = EndpointSelection["runtime"];

const endpointOptions: readonly { value: EndpointTarget; label: string }[] = [
  { value: "default", label: "Padrão" },
  { value: "alternate", label: "Alternativo" },
];

function parseMode(next: string): EndpointSelection["mode"] {
  return next === "individual" ? "individual" : "shared";
}

function parseTarget(next: string): EndpointTarget {
  return next === "alternate" ? "alternate" : "default";
}

function EndpointSelect({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: EndpointTarget;
  disabled: boolean;
  onChange: (next: EndpointTarget) => void;
}) {
  return (
    <label>
      {label}
      <select
        disabled={disabled}
        value={value}
        onChange={(event) => {
          if (!disabled) onChange(parseTarget(event.target.value));
        }}
      >
        {endpointOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function EndpointFields({
  value,
  onChange,
  disabled,
}: {
  value: EndpointSelection;
  onChange: (next: EndpointSelection) => void;
  disabled: boolean;
}) {
  const shared = value.mode === "shared";
  return (
    <fieldset disabled={disabled}>
      <legend>Endpoints do laboratório</legend>
      <div className="range">
        <label>
          Modo dos endpoints
          <select
            disabled={disabled}
            value={value.mode}
            onChange={(event) => {
              if (disabled) return;
              const mode = parseMode(event.target.value);
              onChange(
                mode === "shared"
                  ? { mode, runtime: value.runtime, legacy: value.runtime }
                  : {
                      mode,
                      runtime: value.runtime,
                      legacy: shared ? value.runtime : value.legacy,
                    },
              );
            }}
          >
            <option value="shared">Compartilhado</option>
            <option value="individual">Individual</option>
          </select>
        </label>
        {shared ? (
          <EndpointSelect
            label="Endpoint compartilhado"
            value={value.runtime}
            disabled={disabled}
            onChange={(target) =>
              onChange({ mode: "shared", runtime: target, legacy: target })
            }
          />
        ) : (
          <>
            <EndpointSelect
              label="Endpoint do Runtime"
              value={value.runtime}
              disabled={disabled}
              onChange={(runtime) =>
                onChange({ ...value, mode: "individual", runtime })
              }
            />
            <EndpointSelect
              label="Endpoint do Legacy"
              value={value.legacy}
              disabled={disabled}
              onChange={(legacy) =>
                onChange({ ...value, mode: "individual", legacy })
              }
            />
          </>
        )}
      </div>
      <p>
        {shared
          ? "Runtime e Legacy usam o mesmo endpoint no laboratório."
          : "Runtime e Legacy escolhem endpoints separados no laboratório, entre Padrão e Alternativo."}
      </p>
    </fieldset>
  );
}
