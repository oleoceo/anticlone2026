import type { Overview } from "../admin/overview.js";
import { formatHundredths } from "../../packages/admin/commercial.js";

const labels = {
  paid: "Pago",
  organic: "Orgânico",
  referral: "Referência",
  unknown: "Direto ou desconhecido",
  unavailable: "Indisponível",
};
function reais(cents: string) {
  const digits = cents.padStart(3, "0");
  return (
    "R$ " +
    BigInt(digits.slice(0, -2)).toLocaleString("pt-BR") +
    "," +
    digits.slice(-2)
  );
}

export function CommercialEstimate({
  estimate,
}: {
  estimate: Overview["estimate"];
}) {
  const { arrivals, included, sales, revenueCents, parameters, breakdown } =
    estimate;
  return (
    <section className="coverage" aria-label="Estimativa comercial">
      <h2>Estimativa comercial</h2>
      {!arrivals ? (
        <p>
          {revenueCents !== null && <strong>R$ 0,00 estimados · </strong>}Sem
          chegadas confirmadas de CTA no período.
        </p>
      ) : (
        <>
          {!included && <p>Estimativa indisponível por cadastro incompleto.</p>}
          {revenueCents !== null && sales !== null && (
            <>
              <p>
                <strong>{reais(revenueCents)}</strong> de faturamento estimado
                {included < arrivals && " (parcial)"}
              </p>
              <p>
                Vendas estimadas{included < arrivals && " (parcial)"} ·{" "}
                {sales.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}
              </p>
              <p>
                Chegadas de CTA no cálculo · {included} de {arrivals}
              </p>
              {parameters &&
                parameters.ticketCents !== null &&
                parameters.conversionBps !== null && (
                  <p>
                    {included} × {formatHundredths(parameters.conversionBps)}% ×{" "}
                    {reais(String(parameters.ticketCents))}
                  </p>
                )}
              <p>
                Projeção com a taxa de conversão e o ticket médio atuais de cada
                projeto. As chegadas do laboratório não comprovam vendas.
              </p>
            </>
          )}
          {included < arrivals && (
            <p className="warning">
              Chegadas fora do cálculo · {arrivals - included}. Confira o ticket
              médio e a taxa de conversão no cadastro do projeto.
            </p>
          )}
          <details>
            <summary>Estimativa por origem de tráfego</summary>
            {breakdown.length > 1 && (
              <p>
                O total é arredondado após a soma. Os valores por origem podem
                diferir em centavos.
              </p>
            )}
            <dl className="receipts">
              {breakdown.map((row) => (
                <div key={row.category}>
                  <dt>{labels[row.category]}</dt>
                  <dd>
                    {row.included} de {row.arrivals} no cálculo ·{" "}
                    {row.revenueCents === null
                      ? "Sem estimativa"
                      : reais(row.revenueCents)}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        </>
      )}
    </section>
  );
}
