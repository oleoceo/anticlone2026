import { CoverageSummary } from "./coverage.js";
import { useEffect, useState } from "react";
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
  request: (path: string) => Promise<Overview>;
  open: (id: string) => void;
}) {
  const [data, setData] = useState<Overview | null>(null);
  const [project, setProject] = useState("");
  const [days, setDays] = useState("7");
  function refresh() {
    void run(async () => {
      setData(null);
      const params = new URLSearchParams({ days });
      if (project) params.set("project", project);
      setData(await request("/overview?" + params));
    });
  }
  useEffect(() => {
    refresh();
  }, []);
  return (
    <section className="dashboard" aria-label="Visão geral">
      <h2>Visão geral</h2>
      <form
        className="range"
        onChange={() => setData(null)}
        onSubmit={(event) => {
          event.preventDefault();
          refresh();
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
          </select>
        </label>
        <button disabled={busy}>Atualizar visão geral</button>
      </form>
      {!data && !busy && (
        <p aria-live="polite">
          Selecione “Atualizar visão geral” para consultar os filtros
          escolhidos.
        </p>
      )}
      {data && (
        <>
          <div className="metrics" aria-live="polite">
            <div>
              Projetos cadastrados<strong>{data.projects}</strong>
            </div>
            <div>
              Incidentes ativos agora<strong>{data.active}</strong>
            </div>
            <div>
              Abertos no período<strong>{data.opened}</strong>
            </div>
          </div>
          <CoverageSummary coverage={data.coverage} />
          <h2>Incidentes recentes</h2>
          {data.recent.length > 0 && (
            <p>
              Até cinco aberturas no período, da mais recente à mais antiga. O
              total de ativos inclui também incidentes anteriores.
            </p>
          )}
          {!data.recent.length && <p>Nenhum incidente aberto no período.</p>}
          {data.recent.map((i) => (
            <article key={i.id} className="row">
              <div>
                <small>{i.closedAt ? "ENCERRADO" : "ATIVO"}</small>
                <div>
                  {i.projectName} · {i.hostname}
                </div>
                <code>{i.openedAt.replace("T", " ").replace("Z", " UTC")}</code>
                <code>{i.id}</code>
              </div>
              <button disabled={busy} onClick={() => open(i.projectId)}>
                Abrir projeto
              </button>
            </article>
          ))}
        </>
      )}
    </section>
  );
}
