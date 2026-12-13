import "./primary-nav.css";

export type Area = "dashboard" | "projects" | "incidents" | "settings";

const AREAS: readonly { id: Area; label: string }[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "projects", label: "Meus projetos" },
  { id: "incidents", label: "Incidentes" },
  { id: "settings", label: "Configurações" },
];

export function PrimaryNav({
  active,
  busy,
  onSelect,
}: {
  active: Area;
  busy: boolean;
  onSelect: (area: Area) => void;
}) {
  return (
    <nav className="primary-nav" aria-label="Principal">
      {AREAS.map((area) => (
        <button
          key={area.id}
          type="button"
          disabled={busy}
          aria-pressed={area.id === active}
          onClick={() => {
            if (!busy) onSelect(area.id);
          }}
        >
          {area.label}
        </button>
      ))}
    </nav>
  );
}
