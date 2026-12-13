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
      <h2>Projetos cadastrados</h2>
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
      <p>
        O cadastro local não instala scripts. Os dados são descartados ao
        reiniciar o laboratório.
      </p>
      <p>
        Completa indica que todas as instalações têm registros de Runtime e
        Legacy. Parcial indica que há registros, mas falta alguma fonte em pelo
        menos uma instalação.
      </p>
      <label>
        Buscar projetos
        <input
          type="search"
          value={search}
          placeholder="Nome, UUID ou origem"
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      <div className="range">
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
      {results.map((project) => (
        <button
          type="button"
          key={project.id}
          id={"project-" + project.id}
          className="project"
          disabled={busy}
          onClick={() => open(project.id)}
        >
          <span>
            {project.name}
            <code>{project.originalOrigin}</code>
            <code>{project.id}</code>
            {project.alertsPaused && (
              <p className="warning">Alertas pausados</p>
            )}
            <small>Cobertura · {coverageLabels[project.coverage]}</small>
          </span>
          <b aria-hidden>→</b>
        </button>
      ))}
    </section>
  );
}
