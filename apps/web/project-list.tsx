import type { ListedProject } from "../admin/projects.js";

const coverageLabels = {
  none: "Sem instalações",
  unverified: "Nenhum sinal",
  partial: "Parcial",
  complete: "Completa",
};

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function ProjectList({
  projects,
  archived,
  setArchived,
  search,
  setSearch,
  coverage,
  setCoverage,
  busy,
  open,
}: {
  projects: ListedProject[];
  archived: boolean;
  setArchived: (value: boolean) => void;
  search: string;
  setSearch: (s: string) => void;
  coverage: string;
  setCoverage: (s: string) => void;
  busy: boolean;
  open: (id: string) => void;
}) {
  const query = normalize(search.trim());
  const scoped = projects.filter((p) => p.archived === archived);
  const results = scoped.filter(
    (project) =>
      (coverage === "all" || project.coverage === coverage) &&
      (!query ||
        [project.name, project.id, project.originalOrigin].some((field) =>
          normalize(field).includes(query),
        )),
  );

  return (
    <section aria-label="Lista de projetos">
      <div className="project-filters">
        <label>
          Buscar projetos
          <input
            type="search"
            value={search}
            placeholder="Nome, UUID ou origem"
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <label>
          Situação do projeto
          <select
            disabled={busy}
            value={archived ? "archived" : "current"}
            onChange={(e) => setArchived(e.target.value === "archived")}
          >
            <option value="current">Não arquivados</option>
            <option value="archived">Arquivados</option>
          </select>
        </label>

        <label>
          Cobertura do projeto
          <select
            value={coverage}
            onChange={(event) => setCoverage(event.target.value)}
          >
            <option value="all">Todas</option>
            {Object.entries(coverageLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => {
            setSearch("");
            setCoverage("all");
            setArchived(false);
          }}
        >
          Limpar filtros
        </button>
      </div>
      <p role="status">
        {!scoped.length
          ? "Nenhum projeto nesta lista."
          : !results.length
            ? "Nenhum projeto encontrado com esses filtros."
            : `Projetos exibidos · ${results.length} de ${scoped.length}.`}
      </p>
      <div className="project-grid">
        {results.map((project) => (
          <button
            type="button"
            key={project.id}
            id={"project-" + project.id}
            className="project"
            disabled={busy}
            onClick={() => open(project.id)}
          >
            <span className="card-content">
              {project.name}
              <code>{project.originalOrigin}</code>
              <span className="project-id">{project.id}</span>
              {project.alertsPaused && (
                <p className="warning">Alertas pausados</p>
              )}
              <small>Cobertura · {coverageLabels[project.coverage]}</small>
              <span className="card-numbers">
                <span>
                  Incidentes ativos<strong>{project.activeIncidents}</strong>
                </span>
                <span>
                  Sessões
                  {project.sessionMetrics.coverage === "partial"
                    ? " (parcial)"
                    : ""}
                  <strong>
                    {project.sessionMetrics.sessions ?? "Indisponível"}
                  </strong>
                </span>
              </span>
            </span>
            <b aria-hidden>→</b>
          </button>
        ))}
      </div>
      <details>
        <summary>Como interpretar a cobertura</summary>
        <p>
          Completa indica registros de Runtime e Legacy em todas as instalações.
          Parcial indica que falta uma fonte em pelo menos uma instalação. O
          cadastro não instala o código no site.
        </p>
        <p>
          As sessões contam vínculos vigentes nas evidências de incidentes,
          inclusive encerrados. No laboratório, reiniciar o exemplo descarta os
          dados.
        </p>
      </details>
    </section>
  );
}
