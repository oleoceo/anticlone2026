import { useState } from "react";

type NotificationPanelProps = {
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
  send: () => Promise<{ receivedAt: string }>;
  recipient: string;
};

export function NotificationPanel({
  busy,
  run,
  send,
  recipient,
}: NotificationPanelProps) {
  const [receivedAt, setReceivedAt] = useState<string | null>(null);

  function sendTest() {
    setReceivedAt(null);
    void run(async () => {
      const result = await send();
      setReceivedAt(new Date(result.receivedAt).toISOString());
    });
  }

  return (
    <section className="activity" aria-label="Notificações locais">
      <h2>Notificações locais</h2>
      <p>SMTP local</p>
      <p>Destinatário fixo: {recipient}</p>
      <button type="button" disabled={busy} onClick={sendTest}>
        Enviar teste
      </button>
      <div role="status">
        {receivedAt && (
          <p>
            Recebido localmente em{" "}
            <time dateTime={receivedAt}>
              {receivedAt.replace("T", " ").replace("Z", " UTC")}
            </time>
          </p>
        )}
      </div>
    </section>
  );
}
