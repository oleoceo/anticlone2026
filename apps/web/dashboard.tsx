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
      document.getElementById(focus.current)?.focus();
      focus.current = null;
    }
  }, [detail, busy, result]);
  const data = typeof result === "object" ? result : null;
  const [project, setProject] = useState("");
  const [days, setDays] = useState("7");
  const [range, setRange] = useState({ from: "", to: "" });
  const [domain, setDomain] = useState("");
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
            focus.current = "recent-" + detail.id;
            setDetail(null);
          }}
        />
      </section>
    );
  return (
    <section className="dashboard" aria-label="Visão geral">
      <h2>Visão geral</h2>
      <form
        className="range"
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
                {p.name} · {p.id}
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
        className={data ? undefined : "notice"}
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
          <div className="metrics">
            <div>
              Projetos cadastrados<strong>{data.projects}</strong>
            </div>
            <div className={data.active > 0 ? "has-active" : undefined}>
              Incidentes ativos agora<strong>{data.active}</strong>
            </div>
            <div>
              Abertos no período<strong>{data.opened}</strong>
            </div>
          </div>
          <OpeningTrend trend={data.trend} />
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
          <div className="overview-details">
            <CoverageSummary coverage={data.coverage} />
            <section aria-label="Incidentes recentes">
              <h2>Incidentes recentes</h2>
              {data.recent.length > 0 && (
                <p>
                  Até cinco aberturas no período, da mais recente à mais antiga.
                  O total de ativos inclui também incidentes anteriores.
                </p>
              )}
              {!data.recent.length && (
                <p className="notice">Nenhum incidente aberto no período.</p>
              )}
              {data.recent.map((i) => (
                <article key={i.id} className="row">
                  <div>
                    <small className={i.closedAt ? "closed" : "warning"}>
                      {i.closedAt ? "ENCERRADO" : "ATIVO"}
                    </small>
                    <div id={`incident-project-${i.id}`}>
                      {i.projectName} · {i.hostname}
                    </div>
                    <time dateTime={i.openedAt}>
                      {i.openedAt.replace("T", " ").replace("Z", " UTC")}
                    </time>
                    <code>{i.id}</code>
                  </div>
                  <button
                    id={"recent-" + i.id}
                    aria-describedby={`incident-project-${i.id}`}
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        const item = await request(
                          "/projects/" + i.projectId + "/incidents/" + i.id,
                        );
                        focus.current = "back-to-incidents";
                        setDetailProject(i.projectId);
                        setDetail(item as IncidentDetails);
                      })
                    }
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
                </article>
              ))}
            </section>
          </div>
        </>
      )}
    </section>
  );
}
