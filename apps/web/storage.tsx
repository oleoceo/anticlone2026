import { DeleteProject } from "./delete-project.js";
import { useEffect, useId, useRef, useState } from "react";
import type { CreatedProject, ListedProject } from "../admin/projects.js";

export function Storage({
  projects,
  busy,
  prepare,
  restore,
  remove,
  reload,
}: {
  projects: ListedProject[];
  busy: boolean;
  prepare: (id: string) => Promise<CreatedProject | null>;
  remove?: (id: string, revision: string) => Promise<boolean>;
  restore: (id: string, revision: string) => Promise<boolean>;
  reload: () => Promise<void>;
}) {
  const baseId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusGoal = useRef<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const [pending, setPending] = useState<CreatedProject | null>(null);

  const [generation, resetConfirmation] = useState(0);
  const [deleting, setDeleting] = useState<string | null>(null);
  const archived = projects.filter((project) => project.archived);
  const activePending =
    pending && archived.some((project) => project.id === pending.id)
      ? pending
      : null;

  function requestFocus(target: string) {
    focusGoal.current = target;
    setFocusTick((count) => count + 1);
  }

  useEffect(() => {
    if (busy || !focusGoal.current) return;
    const target = focusGoal.current;
    focusGoal.current = null;
    if (target === "heading") {
      headingRef.current?.focus();
    } else {
      (document.getElementById(target) ?? headingRef.current)?.focus();
    }
  }, [busy, focusTick, activePending, archived.length]);

  async function handlePrepare(id: string, cancelId: string) {
    if (busy) return;
    try {
      const prepared = await prepare(id);
      if (prepared && prepared.id === id && prepared.archived) {
        setPending(prepared);
        requestFocus(cancelId);
        return;
      }
      setPending(null);
      requestFocus("heading");
    } catch {
      setPending(null);
      requestFocus("heading");
    }
  }

  async function handleRestore(target: CreatedProject) {
    if (busy) return;
    try {
      await restore(target.id, target.revision);
    } catch {
      // Erro tratado pelo chamador; reset e foco garantidos abaixo.
    } finally {
      setPending(null);
      requestFocus("heading");
    }
  }

  async function handleReload() {
    if (busy) return;
    resetConfirmation((n) => n + 1);
    setDeleting(null);
    setPending(null);
    try {
      await reload();
    } catch {
      // Erro tratado pelo chamador.
    } finally {
      setPending(null);
      requestFocus("heading");
    }
  }

  return (
    <section className="activity" aria-label="Armazenamento">
      <div className="row">
        <h2 id="storage-heading" ref={headingRef} tabIndex={-1}>
          Armazenamento
        </h2>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            void handleReload();
          }}
        >
          Recarregar
        </button>
      </div>
      <p>
        Projetos arquivados permanecem disponíveis para consulta e podem ser
        restaurados para a lista principal.
      </p>
      {archived.length === 0 ? (
        <p>Nenhum projeto arquivado.</p>
      ) : (
        archived.map((project, index) => {
          const current =
            activePending?.id === project.id ? activePending : null;
          const summaryId = `${baseId}-summary-${index}`;
          const restoreId = `${baseId}-restore-${index}`;
          const cancelId = `${baseId}-cancel-${index}`;
          const displayName = current ? current.name : project.name;
          const displayOrigin = current
            ? current.originalOrigin
            : project.originalOrigin;
          const alertsPaused = current
            ? current.alertsPaused
            : project.alertsPaused;
          return (
            <article key={project.id}>
              <div id={summaryId}>
                <h3>{displayName}</h3>
                <code>{displayOrigin}</code>
                <code>{project.id}</code>
                {alertsPaused && (
                  <p className="warning">Alertas locais pausados</p>
                )}
              </div>
              {deleting ? null : current ? (
                <div aria-live="polite">
                  <p>
                    Confirmar restauração de “{current.name}”? O projeto volta à
                    lista principal com a preferência de alertas anterior.{" "}
                    {current.alertsPaused
                      ? "Os alertas locais permanecem pausados."
                      : "Se os alertas estiverem ativos, a fila anterior será retomada."}
                  </p>
                  <div className="row">
                    <button
                      id={cancelId}
                      aria-describedby={summaryId}
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setPending(null);
                        requestFocus(restoreId);
                      }}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="primary"
                      disabled={busy}
                      aria-describedby={summaryId}
                      onClick={() => {
                        void handleRestore(current);
                      }}
                    >
                      Confirmar restauração
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  id={restoreId}
                  type="button"
                  disabled={busy}
                  aria-describedby={summaryId}
                  onClick={() => {
                    void handlePrepare(project.id, cancelId);
                  }}
                >
                  Restaurar projeto
                </button>
              )}
              {remove &&
                !activePending &&
                (!deleting || deleting === project.id) && (
                  <DeleteProject
                    key={generation}
                    project={project}
                    busy={busy}
                    prepare={prepare}
                    remove={remove}
                    description={summaryId}
                    onPending={setDeleting}
                    onRemoved={() => requestFocus("heading")}
                  />
                )}
            </article>
          );
        })
      )}
    </section>
  );
}
