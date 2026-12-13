import { useEffect, useRef, useState } from "react";

export function ArchiveControl({
  archived,
  revision,
  busy,
  change,
}: {
  archived: boolean;
  revision: string;
  busy: boolean;
  change: () => Promise<void>;
}) {
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    setConfirm(false);
  }, [revision]);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const focusGoal = useRef<"cancel" | "trigger" | null>(null);
  const [focusTick, setFocusTick] = useState(0);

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
  }, [busy, confirm, focusTick]);

  async function handleConfirm() {
    if (busy) return;
    try {
      await change();
    } catch {
      // Erro tratado pelo chamador; confirmação sempre desarmada abaixo.
    } finally {
      setConfirm(false);
      requestFocus("trigger");
    }
  }

  return (
    <section aria-label="Arquivo do projeto">
      {confirm ? (
        <>
          <p>
            {archived
              ? "O projeto volta à lista principal com a preferência de alertas anterior. Se os alertas estiverem ativos, a fila anterior será retomada."
              : "O projeto sai da visão geral. As edições e os alertas ficam suspensos. A coleta e o histórico continuam disponíveis. Envios já reservados podem terminar. Alterações não salvas serão descartadas."}
          </p>
          <div className="row">
            <button
              ref={cancelRef}
              type="button"
              disabled={busy}
              onClick={() => {
                if (busy) return;
                setConfirm(false);
                requestFocus("trigger");
              }}
            >
              Manter como está
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                void handleConfirm();
              }}
            >
              {archived ? "Confirmar restauração" : "Confirmar arquivamento"}
            </button>
          </div>
        </>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          disabled={busy}
          onClick={() => {
            if (busy) return;
            setConfirm(true);
            requestFocus("cancel");
          }}
        >
          {archived ? "Restaurar projeto" : "Arquivar projeto"}
        </button>
      )}
    </section>
  );
}
