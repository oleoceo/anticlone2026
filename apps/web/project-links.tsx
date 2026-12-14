type LinkItem = readonly [id: string, label: string];

type LinkGroup = {
  label: string;
  labOnly?: boolean;
  items: readonly LinkItem[];
};

const GROUPS: readonly LinkGroup[] = [
  {
    label: "Configurar proteção",
    items: [
      ["policies", "Políticas"],
      ["percentages", "Percentuais"],
      ["pages", "Páginas"],
    ],
  },
  {
    label: "Testar",
    labOnly: true,
    items: [
      ["guide", "Guia"],
      ["evaluation", "Avaliar"],
    ],
  },
  {
    label: "Acompanhar",
    items: [
      ["summary", "Resumo"],
      ["incidents", "Incidentes"],
      ["alerts", "Alertas"],
    ],
  },
  {
    label: "Administrar",
    items: [
      ["registration", "Cadastro"],
      ["origins", "Origens"],
      ["installations", "Instalações"],
    ],
  },
];

function focusSection(id: string) {
  const target = document.getElementById("section-" + id);
  target?.focus();
  target?.scrollIntoView({ block: "start" });
}

export function ProjectLinks({ lab }: { lab: boolean }) {
  return (
    <div className="project-links" role="group" aria-label="Seções do projeto">
      {GROUPS.filter((group) => lab || !group.labOnly).map((group) => (
        <div key={group.label} role="group" aria-label={group.label}>
          <h3>{group.label}</h3>
          {group.items.map(([id, label]) => (
            <button key={id} type="button" onClick={() => focusSection(id)}>
              {label}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
