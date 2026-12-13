import { useState } from "react";
import type { ContextSummary } from "../admin/installation-contexts.js";

const SOURCE_LABELS: Record<ContextSummary["source"], string> = {
  runtime: "Runtime",
  legacy: "Legacy",
};

const CONTEXT_LABELS: Record<ContextSummary["context"], string> = {
  http: "http",
  https: "https",
  file: "file",
  srcdoc: "srcdoc",
  unknown: "desconhecido",
};

const ORIGIN_STATE_LABELS: Record<ContextSummary["originState"], string> = {
  absent: "Omitida",
  null: "Nula",
  empty: "Vazia",
  present: "Informada",
};

function isSource(value: unknown): value is ContextSummary["source"] {
  return value === "runtime" || value === "legacy";
}

function isContext(value: unknown): value is ContextSummary["context"] {
  return (
    value === "http" ||
    value === "https" ||
    value === "file" ||
    value === "srcdoc" ||
    value === "unknown"
  );
}

function isOriginState(value: unknown): value is ContextSummary["originState"] {
  return (
    value === "absent" ||
    value === "null" ||
    value === "empty" ||
    value === "present"
  );
}

function formatUtc(iso: string) {
  return iso.replace("T", " ").replace("Z", " UTC");
}

function parseContexts(data: unknown): ContextSummary[] {
  const message = "Contextos retidos inválidos.";
  if (!Array.isArray(data)) {
    throw new Error(message);
  }
  return data.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(message);
    }
    const row = item as Record<string, unknown>;
    const { source, context, originState, count, lastReceivedAt } = row;
    const ms =
      typeof lastReceivedAt === "string" ? Date.parse(lastReceivedAt) : NaN;
    if (
      !isSource(source) ||
      !isContext(context) ||
      !isOriginState(originState) ||
      typeof count !== "number" ||
      !Number.isSafeInteger(count) ||
      count < 1 ||
      !Number.isFinite(ms) ||
      new Date(ms).toISOString() !== lastReceivedAt
    ) {
      throw new Error(message);
    }
    return {
      source,
      context,
      originState,
      count,
      lastReceivedAt,
    };
  });
}

export function InstallationContexts({
  path,
  busy,
  request,
  run,
}: {
  path: string;
  busy: boolean;
  request: (path: string, options?: RequestInit) => Promise<unknown>;
  run: (action: () => Promise<void>) => Promise<void>;
}) {
  const [state, setState] = useState<{
    path: string;
    items: ContextSummary[];
  } | null>(null);
  const items = state?.path === path ? state.items : null;

  function load() {
    const targetPath = path;
    void run(async () => {
      setState(null);
      const next = parseContexts(await request(targetPath));
      setState({ path: targetPath, items: next });
    });
  }

  return (
    <section aria-label="Contextos retidos">
      <button type="button" disabled={busy} onClick={load}>
        {items ? "Atualizar contextos" : "Consultar contextos"}
      </button>
      <div aria-live="polite">
        {items && (
          <>
            <h3>Contextos retidos</h3>
            {items.length === 0 ? (
              <p>Nenhum contexto retido.</p>
            ) : (
              items.map((item) => (
                <article
                  key={`${item.source}-${item.context}-${item.originState}`}
                >
                  <h4>
                    {SOURCE_LABELS[item.source]} · Contexto{" "}
                    {CONTEXT_LABELS[item.context]}
                  </h4>
                  <dl className="receipts">
                    <div>
                      <dt>Estado da origem</dt>
                      <dd>{ORIGIN_STATE_LABELS[item.originState]}</dd>
                    </div>
                    <div>
                      <dt>Registros</dt>
                      <dd>{item.count}</dd>
                    </div>
                    <div>
                      <dt>Último recebimento</dt>
                      <dd>
                        <time dateTime={item.lastReceivedAt}>
                          {formatUtc(item.lastReceivedAt)}
                        </time>
                      </dd>
                    </div>
                  </dl>
                </article>
              ))
            )}
            <p>
              Agregado somente dos registros retidos, sem origem bruta nem nova
              coleta. Contextos registrados não comprovam publicação ou
              hospedagem da página.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
