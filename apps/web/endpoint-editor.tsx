import type { EndpointChange } from "../admin/endpoint-selection.js";
import { useState } from "react";
import { EndpointFields, type EndpointSelection } from "./endpoint-fields.js";

type EndpointConfig = EndpointSelection & { revision: string };
const MODE_LABELS: Record<EndpointSelection["mode"], string> = {
  shared: "Compartilhado",
  individual: "Individual",
};

const TARGET_LABELS: Record<EndpointSelection["runtime"], string> = {
  default: "Padrão",
  alternate: "Alternativo",
};

function isTarget(value: unknown): value is EndpointSelection["runtime"] {
  return value === "default" || value === "alternate";
}

function sameSelection(a: EndpointSelection, b: EndpointSelection) {
  return a.mode === b.mode && a.runtime === b.runtime && a.legacy === b.legacy;
}

function formatUtc(iso: string) {
  return iso.replace("T", " ").replace("Z", " UTC");
}

function parseSelection(data: unknown, message: string): EndpointSelection {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(message);
  }
  const row = data as Record<string, unknown>;
  const { mode, runtime, legacy } = row;
  if (
    (mode !== "shared" && mode !== "individual") ||
    !isTarget(runtime) ||
    !isTarget(legacy) ||
    (mode === "shared" && runtime !== legacy)
  ) {
    throw new Error(message);
  }
  return { mode, runtime, legacy };
}

function parseConfig(data: unknown): EndpointConfig {
  const message = "Configuração de endpoints inválida.";
  const selection = parseSelection(data, message);
  const revision = (data as Record<string, unknown>).revision;
  if (typeof revision !== "string" || !revision.trim()) {
    throw new Error(message);
  }
  return { ...selection, revision };
}

function parseHistory(data: unknown): EndpointChange[] {
  const message = "Histórico de endpoints inválido.";
  if (!Array.isArray(data)) {
    throw new Error(message);
  }
  return data.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(message);
    }
    const row = item as Record<string, unknown>;
    const { revision, changedAt, previous, current } = row;
    const ms = typeof changedAt === "string" ? Date.parse(changedAt) : NaN;
    if (
      typeof revision !== "string" ||
      !revision.trim() ||
      !Number.isFinite(ms) ||
      new Date(ms).toISOString() !== changedAt
    ) {
      throw new Error(message);
    }
    return {
      revision,
      changedAt,
      previous: parseSelection(previous, message),
      current: parseSelection(current, message),
    };
  });
}

export function EndpointEditor({
  path,
  archived,
  csrf,
  busy,
  run,
  request,
}: {
  path: string;
  archived: boolean;
  csrf: string;
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
  request: (path: string, options?: RequestInit) => Promise<unknown>;
}) {
  const [state, setState] = useState<{
    path: string;
    persisted: EndpointConfig;
    draft: EndpointConfig;
    saved: boolean;
    history: EndpointChange[] | null;
  } | null>(null);
  const current = state?.path === path ? state : null;
  const dirty =
    current !== null && !sameSelection(current.draft, current.persisted);

  function load() {
    void run(async () => {
      setState((prev) =>
        prev && prev.path === path
          ? { ...prev, saved: false, history: null }
          : prev,
      );
      const next = parseConfig(await request(path));
      setState({
        path,
        persisted: next,
        draft: next,
        saved: false,
        history: null,
      });
    });
  }

  function save() {
    if (archived || !current) return;
    const payload: EndpointConfig = {
      mode: current.draft.mode,
      runtime: current.draft.runtime,
      legacy:
        current.draft.mode === "shared"
          ? current.draft.runtime
          : current.draft.legacy,
      revision: current.draft.revision,
    };
    void run(async () => {
      setState((prev) =>
        prev && prev.path === path ? { ...prev, saved: false } : prev,
      );
      const next = parseConfig(
        await request(path, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrf,
          },
          body: JSON.stringify(payload),
        }),
      );
      setState({
        path,
        persisted: next,
        draft: next,
        saved: true,
        history: null,
      });
    });
  }

  function loadHistory() {
    if (!current) return;
    void run(async () => {
      setState((prev) =>
        prev && prev.path === path ? { ...prev, history: null } : prev,
      );
      const history = parseHistory(await request(path + "/history"));
      setState((prev) =>
        prev && prev.path === path ? { ...prev, history } : prev,
      );
    });
  }

  return (
    <section aria-label="Endpoints da instalação">
      <button type="button" disabled={busy} onClick={load}>
        {current ? "Recarregar endpoints" : "Ver endpoints da instalação"}
      </button>
      {current && (
        <>
          <EndpointFields
            value={{
              mode: current.draft.mode,
              runtime: current.draft.runtime,
              legacy: current.draft.legacy,
            }}
            disabled={busy || archived}
            onChange={(selection) => {
              if (busy || archived) return;
              setState((prev) =>
                prev && prev.path === path
                  ? {
                      ...prev,
                      draft: { ...selection, revision: prev.draft.revision },
                      saved: false,
                    }
                  : prev,
              );
            }}
          />
          {dirty && !archived && (
            <p role="status" className="warning">
              Há alterações não salvas. As mudanças só serão aplicadas às
              páginas do laboratório após salvar.
            </p>
          )}
          {archived ? (
            <p>Projeto arquivado. Os endpoints estão somente para leitura.</p>
          ) : (
            <button type="button" disabled={busy} onClick={save}>
              Salvar endpoints
            </button>
          )}
          {current.saved && !dirty && (
            <p role="status">
              Endpoints salvos. As páginas controladas do laboratório usarão
              esta configuração no próximo carregamento.
            </p>
          )}
          <button type="button" disabled={busy} onClick={loadHistory}>
            {current.history
              ? "Atualizar histórico de endpoints"
              : "Ver histórico de endpoints"}
          </button>
          {current.history && (
            <section aria-label="Histórico de endpoints" aria-live="polite">
              <h3>Últimas 25 alterações</h3>
              {!current.history.length && <p>Nenhuma mudança registrada.</p>}
              {current.history.map((change) => (
                <article key={change.revision}>
                  <small>
                    <time dateTime={change.changedAt}>
                      {formatUtc(change.changedAt)}
                    </time>
                  </small>
                  {change.previous.mode !== change.current.mode && (
                    <p>
                      Modo · {MODE_LABELS[change.previous.mode]} →{" "}
                      {MODE_LABELS[change.current.mode]}
                    </p>
                  )}
                  {change.previous.runtime !== change.current.runtime && (
                    <p>
                      Runtime · {TARGET_LABELS[change.previous.runtime]} →{" "}
                      {TARGET_LABELS[change.current.runtime]}
                    </p>
                  )}
                  {change.previous.legacy !== change.current.legacy && (
                    <p>
                      Legacy · {TARGET_LABELS[change.previous.legacy]} →{" "}
                      {TARGET_LABELS[change.current.legacy]}
                    </p>
                  )}
                </article>
              ))}
            </section>
          )}
        </>
      )}
    </section>
  );
}
