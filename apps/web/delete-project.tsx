import { useEffect, useId, useRef, useState } from "react";
import type { CreatedProject, ListedProject } from "../admin/projects.js";

export function DeleteProject({
  project,
  busy,
  prepare,
  remove,
  description,
  onPending,
  onRemoved,
}: {
  project: ListedProject;
  busy: boolean;
  prepare: (id: string) => Promise<CreatedProject | null>;
  description: string;
  onPending: (id: string | null) => void;
  onRemoved: () => void;
  remove: (id: string, revision: string) => Promise<boolean>;
}) {
  const summaryId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const focusGoal = useRef<"cancel" | "trigger" | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const [pending, setPending] = useState<CreatedProject | null>(null);
  const [confirmation, setConfirmation] = useState("");

  const activePending =
    pending && pending.id === project.id && pending.archived && project.archived
      ? pending
      : null;

  const exactMatch =
    activePending !== null && confirmation === activePending.id;

  function requestFocus(target: "cancel" | "trigger") {
    focusGoal.current = target;
    setFocusTick((count) => count + 1);
  }

  useEffect(() => {
    if (busy || !focusGoal.current) return;
    const target = focusGoal.current;
    focusGoal.current = null;
    if (target === "cancel") {
      cancelRef.current?.focus();
    } else {
      triggerRef.current?.focus();
    }
  }, [busy, activePending, focusTick]);

  async function handlePrepare() {
    if (busy) return;
    const requestedId = project.id;
    try {
      const prepared = await prepare(requestedId);
      if (
        prepared &&
        prepared.id === requestedId &&
        prepared.archived &&
        prepared.revision.trim().length > 0
      ) {
        onPending(requestedId);
        setPending(prepared);
        setConfirmation("");
        requestFocus("cancel");
        return;
      }
      onPending(null);
      setPending(null);
      setConfirmation("");
      requestFocus("trigger");
    } catch {
      onPending(null);
      setPending(null);
      setConfirmation("");
      requestFocus("trigger");
    }
  }

  async function handleRemove(target: CreatedProject) {
    if (busy || confirmation !== target.id) return;
    try {
      if (await remove(target.id, target.revision)) onRemoved();
    } catch {
      // Erro tratado pelo chamador; confirmação sempre desarmada abaixo.
    } finally {
      onPending(null);
      setPending(null);
      setConfirmation("");
      requestFocus("trigger");
    }
  }

  if (!activePending) {
    return (
      <button
        aria-describedby={description}
        ref={triggerRef}
        type="button"
        disabled={busy}
        onClick={() => {
          void handlePrepare();
        }}
      >
        Excluir projeto definitivamente
      </button>
    );
  }

  return (
    <div aria-live="polite">
      <div id={summaryId}>
        <p className="warning">
          Exclusão definitiva e irreversível de “{activePending.name}”. Todos os
          dados vinculados — páginas, instalações, observações, incidentes,
          evidências, alertas e histórico — serão removidos permanentemente, sem
          retenção nem possibilidade de restauração.
        </p>
        <code>Origem · {activePending.originalOrigin}</code>
        <code>UUID · {activePending.id}</code>
      </div>
      <label>
        Confirmar UUID do projeto
        <input
          type="text"
          value={confirmation}
          disabled={busy}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={(event) => {
            setConfirmation(event.target.value);
          }}
        />
      </label>
      <div className="row">
        <button
          ref={cancelRef}
          type="button"
          disabled={busy}
          aria-describedby={summaryId}
          onClick={() => {
            if (busy) return;
            onPending(null);
            setPending(null);
            setConfirmation("");
            requestFocus("trigger");
          }}
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={busy || !exactMatch}
          aria-describedby={summaryId}
          onClick={() => {
            void handleRemove(activePending);
          }}
        >
          Confirmar exclusão definitiva
        </button>
      </div>
    </div>
  );
}
