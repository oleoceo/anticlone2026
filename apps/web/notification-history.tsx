import { useAlertIncident } from "./activity.js";
import { useState, useRef, useEffect } from "react";
import type { NotificationPage } from "../admin/notification-history.js";
import type { ListedProject } from "../admin/projects.js";
import { NotificationCards } from "./notification-cards.js";
const states = {
  queued: "Na fila",
  paused: "Fila pausada",
  uncertain: "Sem confirmação",
  rejected: "Rejeição",
  accepted: "Aceitos pelo servidor SMTP",
};
export function NotificationHistory({
  projects,
  busy,
  request,
  run,
}: {
  projects: ListedProject[];
  busy: boolean;
  request: (path: string) => Promise<unknown>;
  run: (action: () => Promise<void>) => Promise<void>;
}) {
  const incident = useAlertIncident({ busy, request, run });
  const [page, setPage] = useState<NotificationPage>();
  const [project, setProject] = useState("");
  const [status, setStatus] = useState("");
  const [stack, setStack] = useState<string[]>([]);
  const summary = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (page) summary.current?.focus();
  }, [page]);
  function load(cursors: string[]) {
    void run(async () => {
      const query = new URLSearchParams();
      if (project) query.set("project", project);
      if (status) query.set("status", status);
      const cursor = cursors.at(-1);
      if (cursor) query.set("cursor", cursor);
      const data = await request(
        "/notifications" + (query.size ? "?" + query : ""),
      );
      setStack(cursors);
      setPage(data as NotificationPage);
    });
  }
  return (
    <section aria-label="Histórico global de notificações">
      <h2>Histórico global de notificações</h2>
      {incident.view ??
        (!page && !stack.length ? (
          <button disabled={busy} onClick={() => load([""])}>
            Ver histórico global
          </button>
        ) : (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                load([""]);
              }}
            >
              <label>
                Projeto das notificações
                <select
                  disabled={busy}
                  value={project}
                  onChange={(e) => {
                    setProject(e.target.value);
                    setPage(undefined);
                  }}
                >
                  <option value="">Todos os projetos</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} {p.archived ? "(arquivado)" : ""} · {p.id}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Situação da entrega
                <select
                  disabled={busy}
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setPage(undefined);
                  }}
                >
                  <option value="">Todas</option>
                  {Object.entries(states).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <button disabled={busy}>Aplicar filtros</button>
            </form>
            <p role="status">
              {!page
                ? "Filtros alterados. Aplique os filtros para atualizar a lista."
                : ""}
            </p>
            {page && (
              <>
                <p ref={summary} tabIndex={-1}>
                  Página {stack.length} · {page.items.length} notificações.
                  Totais antes do filtro de situação
                </p>
                <ul>
                  {Object.entries(page.totals).map(([state, total]) => (
                    <li key={state}>
                      {states[state as keyof typeof states]} · {total}
                    </li>
                  ))}
                </ul>
                <NotificationCards
                  items={page.items}
                  busy={busy}
                  onOpen={(item) =>
                    incident.open(
                      item.projectId,
                      item.incidentId,
                      "notification-open-" + item.id,
                    )
                  }
                />
                <button
                  disabled={busy || stack.length < 2}
                  onClick={() => load(stack.slice(0, -1))}
                >
                  Página anterior
                </button>
                <button
                  disabled={busy || !page.nextCursor}
                  onClick={() =>
                    page.nextCursor && load([...stack, page.nextCursor])
                  }
                >
                  Próxima página
                </button>
              </>
            )}
          </>
        ))}
    </section>
  );
}
