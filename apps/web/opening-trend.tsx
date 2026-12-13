import { useId } from "react";
import "./opening-trend.css";

export type OpeningTrendBucket = {
  from: string;
  to: string;
  opened: number;
};

const CHART_WIDTH = 546;
const CHART_HEIGHT = 150;
const PAD_TOP = 10;
const BASELINE_Y = 144;
const PLOT_HEIGHT = BASELINE_Y - PAD_TOP;

function formatRange(bucket: OpeningTrendBucket) {
  return bucket.from === bucket.to
    ? bucket.from
    : `${bucket.from} a ${bucket.to}`;
}

function safeCount(value: number) {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function OpeningTrend({ trend }: { trend: OpeningTrendBucket[] }) {
  const titleId = useId();
  const descId = useId();

  if (!trend.length) {
    return (
      <section className="opening-trend" aria-label="Tendência de aberturas">
        <h2>Tendência de aberturas</h2>
        <p className="notice">
          Nenhum dado de tendência disponível no período.
        </p>
      </section>
    );
  }

  const total = trend.reduce((sum, item) => sum + safeCount(item.opened), 0);
  const peak = trend.reduce(
    (max, item) => Math.max(max, safeCount(item.opened)),
    0,
  );
  const first = trend[0];
  const last = trend[trend.length - 1];
  const periodLabel =
    first.from === last.to ? first.from : `${first.from} a ${last.to}`;
  const bucketLabel = trend.length === 1 ? "intervalo" : "intervalos";
  const openingLabel = total === 1 ? "abertura" : "aberturas";
  const summary =
    total === 0
      ? `0 aberturas em ${trend.length} ${bucketLabel} UTC (${periodLabel}).`
      : `${total} ${openingLabel} em ${trend.length} ${bucketLabel} UTC (${periodLabel}), pico de ${peak}.`;

  const slot = CHART_WIDTH / trend.length;
  const gap =
    trend.length <= 14 ? Math.min(8, slot * 0.25) : trend.length <= 31 ? 2 : 1;
  const barWidth = Math.min(36, Math.max(2, slot - gap));

  return (
    <section className="opening-trend" aria-label="Tendência de aberturas">
      <h2>Tendência de aberturas</h2>
      <p className="opening-trend-summary">{summary}</p>
      <figure className="opening-trend-figure">
        <div className="opening-trend-scale" aria-hidden="true">
          <span>Pico · {peak}</span>
          <span>Base · 0</span>
        </div>
        <svg
          className="opening-trend-chart"
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          role="img"
          aria-labelledby={titleId}
          aria-describedby={descId}
        >
          <title id={titleId}>Tendência de aberturas em UTC</title>
          <desc id={descId}>{summary}</desc>
          <line
            className="opening-trend-grid"
            x1={0}
            y1={PAD_TOP}
            x2={CHART_WIDTH}
            y2={PAD_TOP}
          />
          <line
            className="opening-trend-grid"
            x1={0}
            y1={PAD_TOP + PLOT_HEIGHT / 2}
            x2={CHART_WIDTH}
            y2={PAD_TOP + PLOT_HEIGHT / 2}
          />
          <line
            className="opening-trend-grid"
            x1={0}
            y1={BASELINE_Y}
            x2={CHART_WIDTH}
            y2={BASELINE_Y}
          />
          {trend.map((bucket, index) => {
            const count = safeCount(bucket.opened);
            const height =
              count > 0 && peak > 0 ? (count / peak) * PLOT_HEIGHT : 0;
            const x = index * slot + (slot - barWidth) / 2;
            const y = BASELINE_Y - height;
            return (
              <rect
                key={`${bucket.from}-${bucket.to}-${index}`}
                className={
                  count > 0 ? "opening-trend-bar" : "opening-trend-bar-zero"
                }
                x={x}
                y={y}
                width={barWidth}
                height={height}
                rx={barWidth >= 6 ? 2 : 0}
              >
                <title>
                  {formatRange(bucket)} · {bucket.opened}{" "}
                  {bucket.opened === 1 ? "abertura" : "aberturas"}
                </title>
              </rect>
            );
          })}
        </svg>
        <div className="opening-trend-axis" aria-hidden="true">
          <span>{first.from}</span>
          {last.to !== first.from && <span>{last.to}</span>}
        </div>
      </figure>
      <details className="opening-trend-details">
        <summary>Ver dados da tendência</summary>
        <div className="opening-trend-table-wrap">
          <table className="opening-trend-table">
            <thead>
              <tr>
                <th scope="col">Período (UTC)</th>
                <th scope="col">Aberturas</th>
              </tr>
            </thead>
            <tbody>
              {trend.map((bucket, index) => (
                <tr key={`${bucket.from}-${bucket.to}-${index}`}>
                  <td>
                    {bucket.from === bucket.to ? (
                      <time dateTime={bucket.from}>{bucket.from}</time>
                    ) : (
                      <>
                        <time dateTime={bucket.from}>{bucket.from}</time> a{" "}
                        <time dateTime={bucket.to}>{bucket.to}</time>
                      </>
                    )}
                  </td>
                  <td>{bucket.opened}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
