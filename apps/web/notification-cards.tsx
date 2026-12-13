import type { NotificationItem } from "../admin/notification-history.js";
import { AttemptResult } from "./attempt-result.js";

function parseUtc(value: string | null) {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function formatUtc(iso: string) {
  return iso.replace("T", " ").replace("Z", " UTC");
}

function UtcField({ label, value }: { label: string; value: string | null }) {
  const iso = parseUtc(value);
  return (
    <code>
      {label} ·{" "}
      {iso ? <time dateTime={iso}>{formatUtc(iso)}</time> : "Não informado"}
    </code>
  );
}

export function NotificationCards({ items }: { items: NotificationItem[] }) {
  if (!items.length) {
    return <p>Nenhuma notificação encontrada.</p>;
  }
  return (
    <>
      {items.map((item) => {
        const recipient = item.recipient?.trim() || null;
        return (
          <article key={item.id}>
            <small className={item.failure ? "warning" : undefined}>
              {item.delivery}
            </small>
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
            <p>
              {recipient ? (
                <>Destinatário · {recipient}</>
              ) : (
                "Destinatário não registrado"
              )}
            </p>
            <code>Incidente · {item.incidentId}</code>
            <UtcField label="Criação" value={item.createdAt} />
            <UtcField label="Tentativa" value={item.attemptedAt} />
            <UtcField label="Entrega" value={item.sentAt} />
            <AttemptResult failure={item.failure} />
          </article>
        );
      })}
    </>
  );
}
