import { useState } from "react";
import type { QueueHealth } from "../admin/queue-health.js";

function parseUtc(value: string | null) {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function formatUtc(iso: string) {
  return iso.replace("T", " ").replace("Z", " UTC");
}

function UtcTime({
  value,
  fallback,
}: {
  value: string | null;
  fallback: string;
}) {
  const iso = parseUtc(value);
  if (!iso) return <>{fallback}</>;
  return <time dateTime={iso}>{formatUtc(iso)}</time>;
}

export function QueueHealthPanel({
  busy,
  request,
  run,
}: {
  busy: boolean;
  request: (path: string, options?: RequestInit) => Promise<unknown>;
  run: (action: () => Promise<void>) => Promise<void>;
}) {
  const [data, setData] = useState<QueueHealth | null>(null);

  function load() {
    void run(async () => {
      setData(null);
      setData((await request("/lab/queue-health")) as QueueHealth);
    });
  }

  return (
    <section className="activity" aria-label="Saúde da fila local">
      <div className="row">
        <h2>Saúde da fila local</h2>
        <button type="button" disabled={busy} onClick={load}>
          {data ? "Atualizar saúde da fila" : "Consultar saúde da fila"}
        </button>
      </div>
      <p>
        Consulte as tarefas e notificações de todos os projetos. Os horários são
        exibidos em UTC. Uma pendência, por si só, não indica falha.
      </p>
      <div aria-live="polite">
        {data && (
          <>
            <p>
              Consulta em{" "}
              <UtcTime value={data.checkedAt} fallback="Não informado" />
            </p>
            <h3>Notificações iniciais</h3>
            <dl className="receipts">
              <div>
                <dt>Aguardando reconciliação</dt>
                <dd
                  className={
                    data.pendingReconciliation > 0 ? "warning" : undefined
                  }
                >
                  {data.pendingReconciliation}
                </dd>
              </div>
              <div>
                <dt>Tentativas sem resultado</dt>
                <dd
                  className={
                    data.unfinishedAttempts > 0 ? "warning" : undefined
                  }
                >
                  {data.unfinishedAttempts}
                </dd>
              </div>
              <div>
                <dt>Rejeições temporárias (4xx)</dt>
                <dd
                  className={data.temporaryRejected > 0 ? "warning" : undefined}
                >
                  {data.temporaryRejected}
                </dd>
              </div>
              <div>
                <dt>Rejeições permanentes (5xx)</dt>
                <dd
                  className={data.permanentRejected > 0 ? "warning" : undefined}
                >
                  {data.permanentRejected}
                </dd>
              </div>
              <div>
                <dt>Alerta elegível mais antigo na fila</dt>
                <dd>
                  <UtcTime
                    value={data.oldestQueuedAt}
                    fallback="Nenhum na fila"
                  />
                </dd>
              </div>
              <div>
                <dt>Última tentativa local</dt>
                <dd>
                  <UtcTime value={data.lastAttemptAt} fallback="Sem registro" />
                </dd>
              </div>
              <div>
                <dt>Última entrega local confirmada</dt>
                <dd>
                  <UtcTime
                    value={data.lastAcceptedAt}
                    fallback="Sem registro"
                  />
                </dd>
              </div>
            </dl>
            <h3>Fila de processamento</h3>
            <dl className="receipts">
              <div>
                <dt>Tarefas prontas na fila</dt>
                <dd
                  className={data.pendingJobsReady > 0 ? "warning" : undefined}
                >
                  {data.pendingJobsReady}
                </dd>
              </div>
              <div>
                <dt>Reservas expiradas</dt>
                <dd className={data.expiredLeases > 0 ? "warning" : undefined}>
                  {data.expiredLeases}
                </dd>
              </div>
              <div>
                <dt>Tarefas em quarentena</dt>
                <dd
                  className={data.quarantinedJobs > 0 ? "warning" : undefined}
                >
                  {data.quarantinedJobs}
                </dd>
              </div>
              <div>
                <dt>Tarefa pronta mais antiga</dt>
                <dd>
                  <UtcTime
                    value={data.oldestPendingJobAt}
                    fallback="Nenhuma tarefa pronta"
                  />
                </dd>
              </div>
            </dl>
            <p>
              Tentativas sem resultado não confirmam entrega nem rejeição, e as
              rejeições são acumuladas nos registros retidos, sem reenvio
              automático. O teste manual de notificação não altera estes
              indicadores.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
