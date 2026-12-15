import { ActionSessions } from "./action-sessions.js";
import { CommercialEstimate } from "./commercial-estimate.js";
import { SessionMetricsPanel } from "./session-metrics.js";
import { OpeningTrend } from "./opening-trend.js";
import { IncidentView } from "./activity.js";
import type { IncidentDetails } from "../admin/incidents.js";
import { OverviewDomain } from "./overview-domain.js";
import { CustomPeriod } from "./custom-period.js";
import { CoverageSummary } from "./coverage.js";
import { useEffect, useRef, useState } from "react";
import type { Overview } from "../admin/overview.js";
import type { Project } from "../admin/projects.js";
import "./dashboard.css";

function Results({ data }: { data: Overview }) {
  const { sessionMetrics, arrivals, estimate } = data;
  const cents = estimate.revenueCents;
  const amount = cents === null ? null : BigInt(cents);
  return (
    <section className="overview-results" aria-label="Resultados no período">
      <h2>Resultados no período</h2>
      <dl>
        <div>
          <dt>Sessões com vínculo</dt>
          <dd>{sessionMetrics.sessions ?? "Indisponível"}</dd>
          {sessionMetrics.coverage === "partial" && <dd>Cobertura parcial</dd>}
        </div>
        <div>
          <dt>Receita estimada</dt>
          <dd>
            {amount === null
              ? "Indisponível"
              : `R$ ${(amount / 100n).toLocaleString("pt-BR")},${String(amount % 100n).padStart(2, "0")}`}
          </dd>
          {estimate.included > 0 && estimate.included < estimate.arrivals && (
            <dd>Estimativa parcial</dd>
          )}
        </div>
        <div>
          <dt>Chegadas à página</dt>
          <dd>{arrivals.page}</dd>
        </div>
        <div>
          <dt>Chegadas ao CTA</dt>
          <dd>{arrivals.conversion}</dd>
        </div>
      </dl>
      <p>
        Chegadas contam tentativas confirmadas no destino. A receita é uma
        projeção, sem confirmação de venda.
      </p>
    </section>
  );
}

export function Dashboard({
  projects,
  busy,
  run,
  request,
  open,
}: {
  projects: Project[];
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
  request: (path: string) => Promise<unknown>;
  open: (id: string) => void;
}) {
  const [detailProject, setDetailProject] = useState("");
  const [detail, setDetail] = useState<IncidentDetails | null>(null);
  const focus = useRef<string | null>(null);
  const [result, setResult] = useState<
    Overview | "loading" | "dirty" | "failed"
  >("loading");
  useEffect(() => {
    if (!busy && focus.current) {
      const target = document.getElementById(focus.current);
      if (target?.getClientRects().length) target.focus();
      else if (focus.current === "quick-incident" && activeRecent.length)
        document.getElementById("recent-" + activeRecent[0].id)?.focus();
      focus.current = null;
    }
  }, [detail, busy, result]);
  const data = typeof result === "object" ? result : null;
  const recent = data?.recent ?? [];
  const activeRecent = recent.filter((i) => !i.closedAt);
  const [project, setProject] = useState("");
  const [days, setDays] = useState("7");
  const [range, setRange] = useState({ from: "", to: "" });
  const [domain, setDomain] = useState("");
  const incidentTrigger = useRef("");
  function openIncident(
    i: Overview["recent"][number],
    trigger = "recent-" + i.id,
  ) {
    void run(async () => {
      const item = await request(
        "/projects/" + i.projectId + "/incidents/" + i.id,
      );
      incidentTrigger.current = trigger;
      focus.current = "back-to-incidents";
      setDetailProject(i.projectId);
      setDetail(item as IncidentDetails);
    });
  }
  function refresh(manual = false) {
    void run(async () => {
      setResult("loading");
      const params = new URLSearchParams(days === "custom" ? range : { days });
      if (domain) params.set("domain", domain);
      if (project) params.set("project", project);
      try {
        setResult((await request("/overview?" + params)) as Overview);
      } catch (error) {
        setResult("failed");
        throw error;
      } finally {
        if (manual) focus.current = "overview-status";
      }
    });
  }
  useEffect(() => {
    refresh();
  }, []);
  if (detail)
    return (
      <section className="activity" aria-label="Detalhe do incidente">
        <IncidentView
          key={detail.id}
          projectId={detailProject}
          run={run}
          request={request}
          detail={detail}
          busy={busy}
          back={() => {
            focus.current = incidentTrigger.current;
            setDetail(null);
          }}
        />
      </section>
    );
  return (
    <section className="dashboard" aria-label="Visão geral">
      {data && (
        <p className="overview-glance">
          <b>Ativos agora · {data.active}</b>
          {activeRecent.length > 0 ? (
            <button
              id="quick-incident"
              disabled={busy}
              onClick={() => openIncident(activeRecent[0], "quick-incident")}
            >
              {activeRecent[0].projectName} · {activeRecent[0].hostname} →
            </button>
          ) : (
            <span>Abertos no período · {data.opened}</span>
          )}
        </p>
      )}
      <form
        className="range overview-filters"
        onChange={() => setResult("dirty")}
        onSubmit={(event) => {
          event.preventDefault();
          refresh(true);
        }}
      >
        <label>
          Projeto do resumo
          <select
            disabled={busy}
            value={project}
            onChange={(e) => setProject(e.target.value)}
          >
            <option value="">Todos os projetos</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.originalOrigin}
              </option>
            ))}
          </select>
        </label>
        <label>
          Período de abertura
          <select
            disabled={busy}
            value={days}
            onChange={(e) => setDays(e.target.value)}
          >
            {[7, 30, 90].map((n) => (
              <option key={n} value={n}>
                Últimos {n} dias
              </option>
            ))}
            <option value="custom">Personalizado</option>
          </select>
        </label>
        {days === "custom" && (
          <CustomPeriod
            {...range}
            disabled={busy}
            onChange={(from, to) => setRange({ from, to })}
          />
        )}
        <OverviewDomain
          value={domain}
          disabled={busy}
          onChange={(v) => {
            setDomain(v);
            setResult("dirty");
          }}
        />
        <button className="primary" disabled={busy}>
          Atualizar visão geral
        </button>
      </form>
      <p
        id="overview-status"
        tabIndex={-1}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={data ? "overview-ready" : "notice"}
      >
        {data
          ? "Visão geral atualizada."
          : result === "loading"
            ? "Consultando visão geral…"
            : result === "failed"
              ? "Não foi possível carregar a visão geral. Tente atualizar novamente."
              : "Selecione “Atualizar visão geral” para consultar os filtros escolhidos."}
      </p>
      {data && (
        <>
          <div className="metrics overview-totals">
            <div className={data.active > 0 ? "has-active" : undefined}>
              Incidentes ativos agora<strong>{data.active}</strong>
            </div>
            <div>
              Abertos no período<strong>{data.opened}</strong>
            </div>
            <div>
              Projetos cadastrados<strong>{data.projects}</strong>
            </div>
          </div>
          <div className="overview-board">
            <section
              className="overview-recent"
              aria-label="Incidentes recentes"
            >
              <h2>Incidentes recentes</h2>
              {!recent.length && <p>Nenhum incidente aberto no período.</p>}
              {[...activeRecent, ...recent.filter((i) => i.closedAt)].map(
                (i) => (
                  <article key={i.id} className="incident-entry">
                    <div>
                      <small className={i.closedAt ? "closed" : "warning"}>
                        {i.closedAt ? "ENCERRADO" : "ATIVO"}
                      </small>
                      <time dateTime={i.openedAt}>
                        {i.openedAt.slice(0, 16).replace("T", " ") + " UTC"}
                      </time>
                      <div id={`incident-project-${i.id}`}>
                        {i.projectName} · {i.hostname}
                      </div>
                    </div>
                    <button
                      id={"recent-" + i.id}
                      aria-describedby={`incident-project-${i.id}`}
                      disabled={busy}
                      onClick={() => openIncident(i)}
                    >
                      Abrir incidente
                    </button>
                    <button
                      aria-describedby={`incident-project-${i.id}`}
                      disabled={busy}
                      onClick={() => open(i.projectId)}
                    >
                      Abrir projeto
                    </button>
                    <details>
                      <summary>ID do incidente</summary>
                      <code>{i.id}</code>
                    </details>
                  </article>
                ),
              )}
              {data.active > activeRecent.length && (
                <p className="warning">
                  Há incidentes ativos fora desta lista. Consulte Incidentes
                  para ver os demais.
                </p>
              )}
              {recent.length > 0 && (
                <p>Até cinco aberturas recentes no período. Ativos primeiro.</p>
              )}
            </section>
            <div className="overview-insights">
              <Results data={data} />
              <OpeningTrend trend={data.trend} />
            </div>
          </div>
          <div className="overview-analysis">
            <CoverageSummary coverage={data.coverage} />
            <SessionMetricsPanel metrics={data.sessionMetrics} />
            <ActionSessions counts={data.actionSessions} />
            <section className="coverage" aria-label="Chegadas confirmadas">
              <h2>Chegadas confirmadas</h2>
              <p>Página · {data.arrivals.page}</p>
              <p>Conversão (CTA) · {data.arrivals.conversion}</p>
              <p>
                Cada tentativa conta uma vez quando o destino local responde com
                HTTP 200 no período selecionado (UTC). Só entram provas ainda
                válidas. Uma chegada não comprova compra nem mitigação.
              </p>
            </section>
            <CommercialEstimate estimate={data.estimate} />
          </div>
        </>
      )}
    </section>
  );
}
