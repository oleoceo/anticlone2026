import "./primary-nav.css";

export type Area = "dashboard" | "projects" | "incidents" | "settings";

const icons: Record<Area, string> = {
  dashboard: "M3 3h7v10H3z M14 3h7v6h-7z M3 17h7v4H3z M14 13h7v8h-7z",
  projects:
    "M2 6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z M2 10h20",
  incidents: "M12 3 2 21h20z M12 10v4 M12 17v.25",
  settings:
    "M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0m6 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
};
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
          <svg
            aria-hidden="true"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
            strokeLinecap="round"
          >
            <path d={icons[area.id]} />
          </svg>
          {area.label}
        </button>
      ))}
    </nav>
  );
}
