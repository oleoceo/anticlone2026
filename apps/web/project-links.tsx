import type { ReactNode } from "react";

const tabs = [
  ["summary", "Resumo"],
  ["protection", "Proteção"],
  ["conversions", "Conversões"],
  ["incidents", "Incidentes"],
  ["installation", "Instalação"],
] as const;

export type ProjectTab = (typeof tabs)[number][0];

export function ProjectTabs({
  active,
  select,
  children,
}: {
  active: ProjectTab;
  select: (tab: ProjectTab) => void;
  children: Record<ProjectTab, ReactNode>;
}) {
  return (
    <>
      <div
        role="tablist"
        className="project-tabs"
        aria-label="Seções do projeto"
      >
        {tabs.map(([id, label], index) => (
          <button
            type="button"
            role="tab"
            key={id}
            id={"tab-" + id}
            aria-selected={active === id}
            tabIndex={active === id ? 0 : -1}
            aria-controls={"panel-" + id}
            onClick={() => select(id)}
            onKeyDown={(event) => {
              const next = new Map([
                ["ArrowLeft", index - 1],
                ["ArrowRight", index + 1],
                ["Home", 0],
                ["End", tabs.length - 1],
              ]).get(event.key);
              if (next === undefined) return;
              event.preventDefault();
              const target = tabs[(next + tabs.length) % tabs.length]![0];
              select(target);
              document.getElementById("tab-" + target)?.focus();
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {tabs.map(([id]) => (
        <div
          key={id}
          role="tabpanel"
          id={"panel-" + id}
          aria-labelledby={"tab-" + id}
          hidden={active !== id}
        >
          {children[id]}
        </div>
      ))}
    </>
  );
}
