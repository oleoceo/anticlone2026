import { useState } from "react";
import type { ProjectActivity } from "../admin/inactivity.js";

const WINDOW_LABELS: Record<ProjectActivity["hours"], string> = {
  1: "Última hora",
  24: "Últimas 24 horas",
  168: "Últimos 7 dias",
};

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
  fallback = "Sem dados retidos",
}: {
  value: string | null;
  fallback?: string;
}) {
  const iso = parseUtc(value);
  if (!iso) return <>{fallback}</>;
  return <time dateTime={iso}>{formatUtc(iso)}</time>;
}

export function ProjectActivitySummary({
  empty,
  path,
  busy,
  request,
  run,
}: {
  path: string;
  empty: boolean;
  busy: boolean;
  request: (path: string, options?: RequestInit) => Promise<unknown>;
  run: (action: () => Promise<void>) => Promise<void>;
}) {
  const [hours, setHours] = useState("24");
  const [state, setState] = useState<{
    path: string;
    data: ProjectActivity;
  } | null>(null);
  const result = state?.path === path ? state.data : null;

  return (
    <section className="coverage" aria-label="Atividade do projeto">
      <h3>Atividade do projeto</h3>
      <div className="range">
        <label>
          Janela do resumo do projeto
          <select
            disabled={busy}
            value={hours}
            onChange={(event) => {
              setHours(event.target.value);
              setState(null);
            }}
          >
            <option value="1">Última hora</option>
            <option value="24">Últimas 24 horas</option>
            <option value="168">Últimos 7 dias</option>
          </select>
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              setState(null);
              const data = (await request(
                path + "?hours=" + hours,
              )) as ProjectActivity;
              setState({ path, data });
            })
          }
        >
          Consultar atividade do projeto
        </button>
      </div>
      {!result && empty && <p>Nenhuma instalação vinculada.</p>}
      {result && (
        <div aria-live="polite">
          <p>
            {WINDOW_LABELS[result.hours]} · Consulta em{" "}
            <UtcTime value={result.checkedAt} fallback="Não informado" />
          </p>
          {result.total === 0 ? (
            <p>Nenhuma instalação vinculada.</p>
          ) : (
            <>
              <div className="row">
                <span>Total · {result.total}</span>
                <span>Comunicação recente · {result.recent}</span>
                <span className={result.inactive > 0 ? "warning" : undefined}>
                  Inativas na janela · {result.inactive}
                </span>
                <span>Sem dados retidos · {result.unknown}</span>
              </div>
              <dl className="receipts">
                <div>
                  <dt>Runtime na janela · {result.runtimeRecent}</dt>
                  <dd>
                    Último recebimento · <UtcTime value={result.runtimeAt} />
                  </dd>
                </div>
                <div>
                  <dt>Legacy na janela · {result.legacyRecent}</dt>
                  <dd>
                    Último recebimento · <UtcTime value={result.legacyAt} />
                  </dd>
                </div>
              </dl>
              <p>
                A falta de eventos pode indicar ausência de visitas ou expurgo
                de registros. A consulta não verifica se a página está no ar e
                os horários por fonte podem vir de instalações diferentes.
              </p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
