import type { Overview } from "../admin/overview.js";

type Times = Pick<Overview["coverage"], "runtimeAt" | "legacyAt">;

function LastReceipts({ runtimeAt, legacyAt }: Times) {
  return (
    <dl className="receipts">
      {Object.entries({ Runtime: runtimeAt, Legacy: legacyAt }).map(
        ([source, value]) => (
          <div key={source}>
            <dt>{source}</dt>
            <dd>
              {value ? (
                <time dateTime={value}>
                  {value.replace("T", " ").replace("Z", " UTC")}
                </time>
              ) : (
                "Sem recebimento"
              )}
            </dd>
          </div>
        ),
      )}
    </dl>
  );
}

export function InstallationCoverage(props: Times) {
  const { runtimeAt, legacyAt } = props;
  const label =
    runtimeAt && legacyAt
      ? "Completa"
      : runtimeAt || legacyAt
        ? "Parcial"
        : "Não verificada";
  return (
    <div aria-live="polite">
      <span className="coverage-label" data-state={label}>
        Cobertura · {label}
      </span>
      <LastReceipts {...props} />
    </div>
  );
}

export function CoverageSummary({
  coverage: c,
}: {
  coverage: Overview["coverage"];
}) {
  return (
    <section aria-label="Cobertura das instalações" className="coverage">
      <h2>Cobertura das instalações</h2>
      {c.complete + c.partial + c.unverified === 0 ? (
        <p>Nenhuma instalação no escopo selecionado.</p>
      ) : (
        <>
          <div className="row">
            {[
              ["Completa", c.complete],
              ["Parcial", c.partial],
              ["Não verificada", c.unverified],
            ].map(([label, count]) => (
              <span key={label} className="coverage-label" data-state={label}>
                {label} · {count}
              </span>
            ))}
          </div>
          <p>
            Último recebimento de cada fonte nas instalações selecionadas,
            independentemente do período de abertura.
          </p>
          <LastReceipts {...c} />
          <p>
            A cobertura considera os registros preservados por instalação. As
            duas fontes podem ter comunicado em momentos diferentes.
          </p>
        </>
      )}
    </section>
  );
}
