import type { SessionMetrics } from "../../packages/analytics/session-metrics.js";

const RATE_FORMAT = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  maximumFractionDigits: 1,
});

const labels = {
  complete: "Completa",
  partial: "Parcial",
  unavailable: "Indisponível",
};

function hasSessionsWithoutActions(metrics: SessionMetrics) {
  return (
    metrics.sessions !== null &&
    metrics.eligible === null &&
    metrics.mitigated === null
  );
}

function rateLabel(metrics: SessionMetrics) {
  if (hasSessionsWithoutActions(metrics))
    return "Taxa de mitigação indisponível";
  if (metrics.coverage === "partial")
    return "Oculta enquanto a cobertura for parcial";
  if (metrics.coverage === "complete" && metrics.eligible === 0)
    return "Sem sessões elegíveis no período";
  const rate = metrics.mitigationRate;
  return metrics.coverage === "complete" &&
    rate !== null &&
    Number.isFinite(rate) &&
    rate >= 0 &&
    rate <= 1
    ? RATE_FORMAT.format(rate)
    : "Taxa de mitigação indisponível";
}

export function SessionMetricsPanel({ metrics }: { metrics: SessionMetrics }) {
  const badge = labels[metrics.coverage];
  const unavailable = metrics.coverage === "unavailable";
  const partial = metrics.coverage === "partial";
  const withoutActions = hasSessionsWithoutActions(metrics);
  function count(value: number | null) {
    if (unavailable || value === null) return "Indisponível";
    return partial ? value + " (parcial)" : value;
  }
  return (
    <section aria-label="Sessões em clones" className="coverage">
      <h2>Sessões em clones</h2>
      <div className="row">
        <span className="coverage-label" data-state={badge}>
          Cobertura de sessões · {badge}
        </span>
        <span>Evidências sem vínculo · {metrics.unlinkedEvidence}</span>
      </div>
      <p>
        O período considera o recebimento das evidências em UTC. Cada fonte pode
        enviar vários registros por sessão.
      </p>
      {unavailable ? (
        <p>
          <span>Sessões indisponíveis</span> · <span>{rateLabel(metrics)}</span>
          . As evidências recebidas no período não permitem identificar sessões.
        </p>
      ) : (
        <>
          <dl className="receipts">
            <div>
              <dt>Sessões vinculadas</dt>
              <dd>{count(metrics.sessions)}</dd>
            </div>
            <div>
              <dt>Sessões elegíveis no total</dt>
              <dd>{count(metrics.eligible)}</dd>
            </div>
            <div>
              <dt>Sessões mitigadas</dt>
              <dd>{count(metrics.mitigated)}</dd>
            </div>
            <div>
              <dt>Taxa de mitigação</dt>
              <dd>{rateLabel(metrics)}</dd>
            </div>
          </dl>
          <p>
            {withoutActions
              ? "Contamos apenas sessões com vínculo ativo. O vínculo expira após 24 horas de inatividade. A elegibilidade é medida separadamente por ação. Uma chegada não comprova mitigação."
              : partial
                ? "As contagens incluem apenas as sessões vinculadas."
                : "A taxa indica a proporção de sessões elegíveis com mitigação observada."}
          </p>
        </>
      )}
    </section>
  );
}
