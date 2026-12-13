import { useState } from "react";
export function ArchiveControl({
  archived,
  busy,
  change,
}: {
  archived: boolean;
  busy: boolean;
  change: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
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
            <button disabled={busy} onClick={() => setConfirm(false)}>
              Manter como está
            </button>
            <button disabled={busy} onClick={change}>
              {archived ? "Confirmar restauração" : "Confirmar arquivamento"}
            </button>
          </div>
        </>
      ) : (
        <button disabled={busy} onClick={() => setConfirm(true)}>
          {archived ? "Restaurar projeto" : "Arquivar projeto"}
        </button>
      )}
    </section>
  );
}
