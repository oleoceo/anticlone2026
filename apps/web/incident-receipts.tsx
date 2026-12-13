function parseUtc(value: string | null) {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function formatUtc(iso: string) {
  return iso.replace("T", " ").replace("Z", " UTC");
}

function ReceiptItem({
  label,
  value,
}: {
  label: string;
  value: string | null;
}) {
  const iso = parseUtc(value);
  return (
    <code>
      {label} ·{" "}
      {iso ? <time dateTime={iso}>{formatUtc(iso)}</time> : "Indisponível"}
    </code>
  );
}

export function IncidentReceipts({
  firstReceivedAt,
  lastReceivedAt,
}: {
  firstReceivedAt: string | null;
  lastReceivedAt: string | null;
}) {
  if (firstReceivedAt === null && lastReceivedAt === null) {
    return (
      <span>
        <code>Sem evidências retidas</code>
      </span>
    );
  }
  return (
    <span>
      <ReceiptItem label="Primeiro recebimento" value={firstReceivedAt} />
      <ReceiptItem label="Último recebimento" value={lastReceivedAt} />
    </span>
  );
}
