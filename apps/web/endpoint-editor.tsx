import { useState } from "react";
import { EndpointFields, type EndpointSelection } from "./endpoint-fields.js";

type EndpointConfig = EndpointSelection & { revision: string };

function isTarget(value: unknown): value is EndpointSelection["runtime"] {
  return value === "default" || value === "alternate";
}

function sameSelection(a: EndpointSelection, b: EndpointSelection) {
  return a.mode === b.mode && a.runtime === b.runtime && a.legacy === b.legacy;
}

function parseConfig(data: unknown): EndpointConfig {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Configuração de endpoints inválida.");
  }
  const row = data as Record<string, unknown>;
  const { mode, runtime, legacy, revision } = row;
  if (
    (mode !== "shared" && mode !== "individual") ||
    !isTarget(runtime) ||
    !isTarget(legacy) ||
    (mode === "shared" && runtime !== legacy) ||
    typeof revision !== "string" ||
    !revision.trim()
  ) {
    throw new Error("Configuração de endpoints inválida.");
  }
  return { mode, runtime, legacy, revision };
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
  } | null>(null);
  const current = state?.path === path ? state : null;
  const dirty =
    current !== null && !sameSelection(current.draft, current.persisted);

  function load() {
    void run(async () => {
      setState((prev) =>
        prev && prev.path === path ? { ...prev, saved: false } : prev,
      );
      const next = parseConfig(await request(path));
      setState({ path, persisted: next, draft: next, saved: false });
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
      setState({ path, persisted: next, draft: next, saved: true });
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
        </>
      )}
    </section>
  );
}
