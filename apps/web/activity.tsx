import { EvidenceNavigation } from "./evidence-navigation.js";
import { AttemptResult } from "./attempt-result.js";
import { IncidentTimeline } from "./incident-timeline.js";
import { IncidentReceipts } from "./incident-receipts.js";
import {
  IncidentFilters,
  type IncidentFilterValues,
} from "./incident-filters.js";
import type { Alert } from "../admin/alerts.js";
import type { Summary } from "../admin/summary.js";
import { useEffect, useRef, useState } from "react";
import type { Incident, IncidentDetails } from "../admin/incidents.js";

type ActivityProps = {
  openCenter: (filters: IncidentFilterValues, query: URLSearchParams) => void;
  pageChange: { id: string; archived: boolean } | null;
  projectId: string;
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
  request: (path: string) => Promise<unknown>;
};
function time(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "Não informado";
  return new Date(value).toISOString().replace("T", " ").replace("Z", " UTC");
}
export function ProjectSummary({
  projectId,
  busy,
  request,
  run,
}: Pick<ActivityProps, "projectId" | "busy" | "request" | "run">) {
  const base = "/projects/" + projectId;
  const [days, setDays] = useState("7");
  const [summary, setSummary] = useState<Summary | null>(null);
  return (
    <section className="activity" aria-label="Resumo do período">
      <h2 tabIndex={-1} id="section-summary">
        Resumo do período
      </h2>
      <form
        className="range"
        onChange={() => setSummary(null)}
        onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          void run(async () => {
            setSummary(null);
            const end =
              days === "custom"
                ? Date.parse(values.get("end") + "T00:00:00Z") + 86400000
                : Date.now();
            const start =
              days === "custom"
                ? Date.parse(values.get("start") + "T00:00:00Z")
                : end - Number(days) * 86400000;
            if (!(start < end)) throw Error("Confira a ordem das datas.");
            const params = new URLSearchParams({
              from: new Date(start).toISOString(),
              to: new Date(end).toISOString(),
            });
            setSummary((await request(base + "/summary?" + params)) as Summary);
          });
        }}
      >
        <label>
          Período do resumo
          <select
            value={days}
            disabled={busy}
            onChange={(event) => setDays(event.target.value)}
          >
            {[7, 30, 90].map((n) => (
              <option key={n} value={n}>
                Últimos {n} dias
              </option>
            ))}
            <option value="custom">Personalizado (UTC)</option>
          </select>
        </label>
        {days === "custom" && (
          <>
            <label>
              Início
              <input type="date" name="start" required disabled={busy} />
            </label>
            <label>
              Fim inclusivo
              <input type="date" name="end" required disabled={busy} />
            </label>
          </>
        )}
        <button disabled={busy}>Consultar resumo</button>
      </form>
      {summary && (
        <div className="metrics" aria-live="polite">
          {Object.entries({
            Runtime: summary.runtime,
            Legacy: summary.legacy,
            "Novos incidentes": summary.incidents,
            "Alertas entregues": summary.delivered,
          }).map(([label, value]) => (
            <div key={label}>
              {label}
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      )}
      <p>
        Runtime e Legacy contam registros recebidos. O período se aplica apenas
        ao resumo.
      </p>
    </section>
  );
}
export function ProjectActivity({
  openCenter,
  pageChange,
  projectId,
  busy,
  run,
  request,
}: ActivityProps) {
  const [incidents, setIncidents] = useState<Incident[] | null>(null);
  const focusTarget = useRef<string | null>(null);
  const [detail, setDetail] = useState<IncidentDetails | null>(null);
  useEffect(() => {
    if (!focusTarget.current || busy) return;
    document.getElementById(focusTarget.current)?.focus();
    focusTarget.current = null;
  }, [busy, detail]);
  const alertIncident = useAlertIncident({ busy, request, run, pageChange });
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const base = "/projects/" + projectId;
  const path = base + "/incidents";
  const [filters, setFilters] = useState<IncidentFilterValues>({
    status: "all",
    traffic: "",
    domain: "",
    from: "",
    to: "",
  });
  const [dirty, setDirty] = useState(false);
  const query = new URLSearchParams();
  if (filters.status !== "all") query.set("status", filters.status);
  for (const key of ["traffic", "domain", "from", "to"] as const)
    if (filters[key]) query.set(key, filters[key]);
  function load() {
    void run(async () => {
      setIncidents(
        (await request(query.size ? path + "?" + query : path)) as Incident[],
      );
      setDetail(null);
      setDirty(false);
    });
  }
  return (
    <>
      <section className="activity" aria-label="Incidentes do projeto">
        <h2 tabIndex={-1} id="section-incidents">
          Incidentes
        </h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load();
          }}
        >
          <IncidentFilters
            value={filters}
            disabled={busy}
            onChange={(v) => {
              setFilters(v);
              setDirty(true);
              setDetail(null);
            }}
          />
          <button disabled={busy}>
            {incidents ? "Atualizar incidentes" : "Ver incidentes"}
          </button>
        </form>
        {dirty && incidents && (
          <p role="status">Atualize os incidentes para aplicar os filtros.</p>
        )}
        {detail ? (
          <IncidentView
            key={detail.id}
            pageChange={pageChange}
            projectId={projectId}
            run={run}
            request={request}
            busy={busy}
            detail={detail}
            back={() => {
              focusTarget.current = "project-incident-" + detail.id;
              setDetail(null);
            }}
          />
        ) : (
          !dirty &&
          incidents && (
            <>
              <p>
                {incidents.length
                  ? "Até 50 incidentes, do mais recente ao mais antigo."
                  : query.size
                    ? "Nenhum incidente com estes filtros."
                    : "Nenhum incidente neste projeto."}
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => openCenter(filters, query)}
              >
                Abrir na Central
              </button>
              {incidents.map((i) => (
                <button
                  key={i.id}
                  disabled={busy}
                  className="project"
                  id={"project-incident-" + i.id}
                  onClick={() =>
                    run(async () => {
                      const data = (await request(
                        path + "/" + i.id,
                      )) as IncidentDetails;
                      focusTarget.current = "back-to-incidents";
                      setDetail(data);
                    })
                  }
                >
                  <span>
                    {i.hostname} · {i.closedAt ? "Encerrado" : "Confirmado"}
                    <code>ID · {i.id}</code>
                    <code>
                      {time(i.openedAt)} · {i.delivery}
                    </code>
                    <IncidentReceipts
                      firstReceivedAt={i.firstReceivedAt}
                      lastReceivedAt={i.lastReceivedAt}
                    />
                    <small>
                      Runtime {i.runtime} · Legacy {i.legacy}
                    </small>
                  </span>
                  <b aria-hidden>→</b>
                </button>
              ))}
            </>
          )
        )}
      </section>
      <section className="activity" aria-label="Histórico de alertas">
        <div className="row">
          <h2 tabIndex={-1} id="section-alerts">
            Histórico de alertas
          </h2>
          {!alertIncident.view && (
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  setAlerts((await request(base + "/alerts")) as Alert[]);
                })
              }
            >
              {alerts ? "Atualizar alertas" : "Ver alertas"}
            </button>
          )}
        </div>
        {alertIncident.view ?? (
          <>
            <p>
              Até 50 alertas iniciais mais recentes. A entrega é confirmada pelo
              servidor de e-mail local.
            </p>
            <div aria-live="polite">
              {alerts?.length === 0 && <p>Nenhum alerta neste projeto.</p>}
              {alerts?.map((a) => (
                <article key={a.id}>
                  <strong id={"alert-host-" + a.id}>
                    {a.hostname} · {a.delivery}
                  </strong>
                  <code id={"alert-id-" + a.id}>Incidente {a.incidentId}</code>
                  Criação · {time(a.createdAt)}
                  <br />
                  Tentativa · {time(a.attemptedAt)}
                  <br />
                  {a.delivery === "Aceito pela Brevo"
                    ? "Aceite SMTP"
                    : "Entrega"}{" "}
                  · {time(a.sentAt)}
                  <AttemptResult failure={a.failure} />
                  <button
                    type="button"
                    disabled={busy}
                    id={"alert-open-" + a.id}
                    aria-describedby={`alert-host-${a.id} alert-id-${a.id}`}
                    onClick={() =>
                      alertIncident.open(
                        projectId,
                        a.incidentId,
                        "alert-open-" + a.id,
                      )
                    }
                  >
                    Abrir incidente
                  </button>
                </article>
              ))}
            </div>
          </>
        )}
      </section>
    </>
  );
}

export class IncidentMissing extends Error {}

export function useAlertIncident({
  busy,
  request,
  run,
  pageChange,
}: Pick<ActivityProps, "busy" | "request" | "run"> & {
  pageChange?: ActivityProps["pageChange"];
}) {
  const [selected, setSelected] = useState<{
    projectId: string;
    detail: IncidentDetails;
    trigger: string;
  } | null>(null);
  const focus = useRef<string | null>(null);
  useEffect(() => {
    if (busy || !focus.current) return;
    document.getElementById(focus.current)?.focus();
    focus.current = null;
  }, [busy, selected]);
  function open(projectId: string, incidentId: string, trigger: string) {
    focus.current = trigger;
    void run(async () => {
      const detail = (await request(
        `/projects/${projectId}/incidents/${incidentId}`,
      ).catch((error) => {
        if (error instanceof IncidentMissing)
          throw Error("Incidente indisponível. Atualize o histórico.");
        throw error;
      })) as IncidentDetails;
      focus.current = "back-to-alerts";
      setSelected({ projectId, detail, trigger });
    });
  }
  const view = selected && (
    <IncidentView
      fromAlert
      projectId={selected.projectId}
      detail={selected.detail}
      busy={busy}
      pageChange={pageChange}
      run={run}
      request={request}
      back={() => {
        focus.current = selected.trigger;
        setSelected(null);
      }}
    />
  );
  return { open, view };
}

export function IncidentView({
  fromAlert = false,
  detail: initial,
  pageChange,
  projectId,
  run,
  request,
  busy,
  back,
}: {
  fromAlert?: boolean;
  detail: IncidentDetails;
  pageChange?: ActivityProps["pageChange"];
  projectId: string;
  run: ActivityProps["run"];
  request: ActivityProps["request"];
  busy: boolean;
  back: () => void;
}) {
  const [detail, setDetail] = useState(initial);
  const seen = useRef(pageChange);
  useEffect(() => {
    if (seen.current === pageChange) return;
    seen.current = pageChange;
    if (pageChange)
      setDetail(
        (old) =>
          old && {
            ...old,
            evidence: old.evidence.map((e) =>
              e.catalogPage?.id === pageChange.id
                ? {
                    ...e,
                    catalogPage: {
                      ...e.catalogPage,
                      archived: pageChange.archived,
                    },
                  }
                : e,
            ),
          },
      );
  }, [pageChange]);
  const [stack, setStack] = useState([""]);
  const retryFocus = useRef<HTMLElement | null>(null);
  const firstStack = useRef(stack);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (stack !== firstStack.current) heading.current?.focus();
  }, [stack]);
  useEffect(() => {
    if (busy || !retryFocus.current) return;
    retryFocus.current.focus();
    retryFocus.current = null;
  }, [busy]);
  function paginate(next: string[]) {
    retryFocus.current =
      document.activeElement instanceof HTMLButtonElement
        ? document.activeElement
        : null;
    void run(async () => {
      const cursor = next.at(-1);
      const data = await request(
        "/projects/" +
          projectId +
          "/incidents/" +
          initial.id +
          (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
      );
      retryFocus.current = null;
      setDetail(data as IncidentDetails);
      setStack(next);
    });
  }
  return (
    <div>
      <button
        id={fromAlert ? "back-to-alerts" : "back-to-incidents"}
        disabled={busy}
        onClick={back}
      >
        {fromAlert ? "Voltar aos alertas" : "← Lista de incidentes"}
      </button>
      <h3>
        {detail.hostname} · {detail.closedAt ? "Encerrado" : "Confirmado"}
      </h3>
      <code>{detail.id}</code>
      <p>
        Abertura · {time(detail.openedAt)}
        {detail.closedAt && (
          <>
            <br />
            Encerramento · {time(detail.closedAt)}
          </>
        )}
        <br />
        Alerta · {detail.delivery}
      </p>
      <IncidentReceipts
        firstReceivedAt={detail.firstReceivedAt}
        lastReceivedAt={detail.lastReceivedAt}
      />
      <section aria-label="Sessões do incidente">
        <h3>Sessões do incidente</h3>
        <p>
          {detail.sessionMetrics.sessions === null ? (
            "Sessões indisponíveis"
          ) : (
            <>
              Sessões vinculadas · {detail.sessionMetrics.sessions}
              {detail.sessionMetrics.coverage === "partial" && " (parcial)"}
            </>
          )}
        </p>
        <p>Evidências sem vínculo · {detail.sessionMetrics.unlinkedEvidence}</p>
        <p>
          Inclui todas as páginas de evidências retidas desta ocorrência. Uma
          sessão com vínculo vigente conta uma vez, mesmo com duas fontes. A
          contagem não identifica visitantes únicos.
        </p>
      </section>
      <IncidentTimeline events={detail.timeline} />
      {detail.routes.length > 0 && (
        <section aria-label="Caminhos do incidente">
          <h3>Caminhos do incidente</h3>
          <p>
            Todas as evidências ainda disponíveis, inclusive as anteriores às 50
            mais recentes. Uma visita pode gerar mais de uma evidência.
          </p>
          {detail.routes.map((route) => (
            <article key={route.pagePath ?? "unknown"}>
              <b>{route.pagePath ?? "Caminho não informado ou inválido"}</b>
              <p>
                Runtime {route.runtime} · Legacy {route.legacy}
              </p>
            </article>
          ))}
        </section>
      )}
      <h3
        aria-describedby={
          fromAlert ? "alert-evidence-summary" : "evidence-summary"
        }
        ref={heading}
        tabIndex={-1}
      >
        Evidências por fonte
      </h3>
      <p id={fromAlert ? "alert-evidence-summary" : "evidence-summary"}>
        Página {stack.length} · Runtime {detail.runtime} · Legacy{" "}
        {detail.legacy} · até 50 registros por página
      </p>
      {detail.evidence.length > 0 && (
        <p>
          O painel compara o caminho informado com o catálogo atual do projeto.
          Caminhos iguais não comprovam que o conteúdo é o mesmo.
        </p>
      )}
      {!detail.evidence.length && (
        <p>
          {stack.length > 1
            ? "Nenhuma evidência nesta página. Volte à página anterior."
            : "Nenhuma evidência disponível. O incidente foi preservado."}
        </p>
      )}
      {detail.evidence.map((e, index) => (
        <article key={stack.length + "-" + index}>
          <code>Instalação · {e.installationId}</code>
          <small>
            {e.source === "legacy" ? "Legacy" : "Runtime"} ·{" "}
            {e.artifactVersion ? "v" + e.artifactVersion : "Versão ausente"}
          </small>
          <code>{e.origin ?? "Origem indisponível"}</code>
          <p>Caminho informado · {e.pagePath ?? "Não informado"}</p>
          {e.pagePath &&
            (e.atProcessing ? (
              <div>
                <small>Ao processar · {time(e.atProcessing.checkedAt)}</small>
                {e.atProcessing.page ? (
                  <>
                    <p>
                      {e.atProcessing.page.served
                        ? "Original já servido"
                        : "Cadastro manual na ocasião"}{" "}
                      · {e.atProcessing.page.archived ? "Arquivada" : "Ativa"}
                    </p>
                    <code>Página na ocasião · {e.atProcessing.page.id}</code>
                  </>
                ) : (
                  <p>Sem página correspondente na ocasião</p>
                )}
              </div>
            ) : (
              <p>Sem registro histórico do catálogo</p>
            ))}
          {e.pagePath && <small>Catálogo atual</small>}
          {e.catalogPage ? (
            <div>
              <p>
                {e.catalogPage.served
                  ? "Caminho servido pelo original"
                  : "Mesmo caminho no cadastro manual"}
              </p>
              <code>Página · {e.catalogPage.id}</code>
              {e.catalogPage.archived && <p>Página arquivada</p>}
            </div>
          ) : (
            <p>
              {e.pagePath
                ? "Caminho fora do catálogo"
                : "Sem caminho para comparar"}
            </p>
          )}
          Observado · {time(e.observedAt)}
          <br />
          Recebido · {time(e.receivedAt)}
        </article>
      ))}
      <EvidenceNavigation
        page={stack.length}
        busy={busy}
        hasNext={!!detail.nextEvidenceCursor}
        onPrevious={() => paginate(stack.slice(0, -1))}
        onNext={() =>
          detail.nextEvidenceCursor &&
          paginate([...stack, detail.nextEvidenceCursor])
        }
      />
    </div>
  );
}
