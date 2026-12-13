import type { TimelineEvent } from "../admin/incidents.js";

const LABELS: Record<TimelineEvent["kind"], string> = {
  opened: "Incidente aberto",
  firstReceived: "Primeiro recebimento",
  lastReceived: "Último recebimento",
  queued: "Alerta na fila local",
  attempted: "Tentativa de envio local",
  sent: "Entrega local confirmada",
  closed: "Incidente encerrado",
};

function formatUtc(iso: string) {
  return iso.replace("T", " ").replace("Z", " UTC");
}

export function IncidentTimeline({ events }: { events: TimelineEvent[] }) {
  return (
    <section aria-label="Linha do tempo">
      <h3>Linha do tempo</h3>
      {events.length === 0 ? (
        <p>Nenhum evento registrado.</p>
      ) : (
        <ol>
          {events.map((item) => (
            <li key={item.kind}>
              <span>{LABELS[item.kind]}</span>
              <code>
                <time dateTime={item.at}>{formatUtc(item.at)}</time>
              </code>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
