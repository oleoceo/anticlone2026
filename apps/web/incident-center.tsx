import { useState, useRef, useEffect } from "react";
import type { IncidentPage } from "../admin/incident-center.js";
import type { IncidentDetails } from "../admin/incidents.js";
import type { ListedProject } from "../admin/projects.js";
import {
  IncidentFilters,
  type IncidentFilterValues,
} from "./incident-filters.js";
import { IncidentCenterCards } from "./incident-center-cards.js";
import { IncidentView } from "./activity.js";

export function IncidentCenter({
  initial,
  initialFilters,
  initialProject,
  busy,
  projects,
  request,
  run,
}: {
  initial: IncidentPage;
  initialFilters?: IncidentFilterValues;
  initialProject?: string;
  busy: boolean;
  projects: ListedProject[];
  request: (path: string) => Promise<unknown>;
  run: (action: () => Promise<void>) => Promise<void>;
}) {
  const [filters, setFilters] = useState<IncidentFilterValues>(() => ({
    status: "all",
    traffic: "",
    domain: "",
    from: "",
    to: "",
    ...initialFilters,
  }));
  const [project, setProject] = useState(initialProject ?? "");
  const [page, setPage] = useState(initial);
  const [history, setHistory] = useState<string[]>([""]);
  const [dirty, setDirty] = useState(false);
  const [detailProject, setDetailProject] = useState("");
  const [detail, setDetail] = useState<IncidentDetails | null>(null);
  const focusTarget = useRef<string | null>(
    initialProject ? "center-results" : null,
  );
  useEffect(() => {
    if (busy || !focusTarget.current) return;
    document.getElementById(focusTarget.current)?.focus();
    focusTarget.current = null;
  }, [busy, detail, page]);
  function load(stack: string[]) {
    const params = new URLSearchParams();
    if (project) params.set("project", project);
    if (filters.status !== "all") params.set("status", filters.status);
    for (const key of ["traffic", "domain", "from", "to"] as const)
      if (filters[key]) params.set(key, filters[key]);
    const cursor = stack[stack.length - 1];
    if (cursor) params.set("cursor", cursor);
    void run(async () => {
      const data = (await request(
        params.size ? "/incidents?" + params : "/incidents",
      )) as IncidentPage;
      focusTarget.current = "center-results";
      setPage(data);
      setHistory(stack);
      setDirty(false);
    });
  }
  return (
    <section className="activity" aria-label="Central de incidentes">
      <h1>Central de incidentes</h1>
      {detail ? (
        <>
          <p>
            Projeto · {page.items.find((i) => i.id === detail.id)?.projectName}
          </p>
          <IncidentView
            key={detail.id}
            projectId={detailProject}
            run={run}
            request={request}
            detail={detail}
            busy={busy}
            back={() => {
              focusTarget.current = "open-incident-" + detail.id;
              setDetail(null);
            }}
          />
        </>
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              load([""]);
            }}
          >
            <label>
              Projeto dos incidentes
              <select
                disabled={busy}
                value={project}
                onChange={(e) => {
                  setProject(e.target.value);
                  setDirty(true);
                }}
              >
                <option value="">
                  Todos os projetos, inclusive arquivados
                </option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.archived ? " · Arquivado" : ""} · {p.id}
                  </option>
                ))}
              </select>
            </label>
            <IncidentFilters
              value={filters}
              onReset={() => setProject("")}
              disabled={busy}
              onChange={(v) => {
                setFilters(v);
                setDirty(true);
              }}
            />
            <button disabled={busy} className="primary">
              Aplicar filtros
            </button>
          </form>
          {dirty ? (
            <p role="status">
              Aplique os filtros para consultar os incidentes.
            </p>
          ) : (
            <>
              <p id="center-results" tabIndex={-1} role="status">
                Página {history.length} · {page.items.length}{" "}
                {page.items.length === 1 ? "resultado" : "resultados"} ·
                Aberturas mais recentes primeiro
              </p>
              <IncidentCenterCards
                items={page.items}
                busy={busy}
                onOpen={(projectId, id) =>
                  void run(async () => {
                    const data = (await request(
                      "/projects/" + projectId + "/incidents/" + id,
                    )) as IncidentDetails;
                    focusTarget.current = "back-to-incidents";
                    setDetailProject(projectId);
                    setDetail(data);
                  })
                }
              />
              <div className="row">
                {history.length > 1 && (
                  <button
                    disabled={busy}
                    onClick={() => load(history.slice(0, -1))}
                  >
                    Página anterior
                  </button>
                )}
                {page.nextCursor && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (page.nextCursor) load([...history, page.nextCursor]);
                    }}
                  >
                    Próxima página
                  </button>
                )}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
