import { useId } from "react";
import { IncidentReceipts } from "./incident-receipts.js";

import type { IncidentPage } from "../admin/incident-center.js";

export type IncidentCenterItem = IncidentPage["items"][number];

function parseUtc(value: string) {
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function formatUtc(iso: string) {
  return iso.replace("T", " ").replace("Z", " UTC");
}

function UtcStamp({ label, value }: { label: string; value: string }) {
  const iso = parseUtc(value);
  return (
    <code>
      {label} ·{" "}
      {iso ? <time dateTime={iso}>{formatUtc(iso)}</time> : "Indisponível"}
    </code>
  );
}

export function IncidentCenterCards({
  items,
  busy,
  onOpen,
}: {
  items: IncidentCenterItem[];
  busy: boolean;
  onOpen: (projectId: string, incidentId: string) => void;
}) {
  const baseId = useId();
  if (!items.length) {
    return <p>Nenhum incidente encontrado.</p>;
  }
  return (
    <>
      {items.map((item, index) => {
        const summaryId = `${baseId}-${index}`;
        return (
          <article key={item.id}>
            <div id={summaryId}>
              <small>{item.closedAt ? "Encerrado" : "Ativo"}</small>
              <h3>{item.hostname}</h3>
              <p>
                Projeto · {item.projectName}
                {item.archived && (
                  <>
                    {" "}
                    · <span className="warning">Projeto arquivado</span>
                  </>
                )}
              </p>
            </div>
            <p>
              <strong>
                Sessões vinculadas ·{" "}
                {item.sessionMetrics.sessions ?? "Indisponível"}
              </strong>
              {item.sessionMetrics.coverage === "partial" && " (parcial)"}
              <br />
              Evidências sem vínculo · {item.sessionMetrics.unlinkedEvidence}
            </p>
            <code>{item.id}</code>
            <UtcStamp label="Abertura" value={item.openedAt} />
            {item.closedAt && (
              <UtcStamp label="Encerramento" value={item.closedAt} />
            )}
            <IncidentReceipts
              firstReceivedAt={item.firstReceivedAt}
              lastReceivedAt={item.lastReceivedAt}
            />
            <p>
              Runtime {item.runtime} · Legacy {item.legacy} · Entrega ·{" "}
              {item.delivery}
            </p>
            <button
              id={"open-incident-" + item.id}
              type="button"
              disabled={busy}
              aria-describedby={summaryId}
              onClick={() => {
                if (!busy) onOpen(item.projectId, item.id);
              }}
            >
              Abrir incidente
            </button>
          </article>
        );
      })}
    </>
  );
}
