import { useEffect, useId, useRef, useState } from "react";
import type { HttpsPlan } from "../admin/https-plan.js";
import { parseHttpsDestination } from "../shared/https-destination.js";

export class HttpsPlanConflict extends Error {}

export class HttpsFieldError extends Error {
  constructor(readonly field: "first" | "second" | "both") {
    super(
      field === "both"
        ? "Os endereços HTTPS 1 e 2 apontam para o mesmo destino. Informe dois endereços diferentes."
        : `Endereço HTTPS ${field === "first" ? 1 : 2} inválido. Use um domínio HTTPS sem credenciais, parâmetros ou fragmentos. Remova os segmentos . ou .. do caminho.`,
    );
  }

  affects(field: "first" | "second") {
    return this.field === "both" || this.field === field;
  }
}

// Older rows may satisfy the database constraint without passing HTTPS validation.
function savedAddress(value: string) {
  return parseHttpsDestination(value) === null ? "" : value;
}

function isInitialPlan(plan: HttpsPlan) {
  return (
    plan.revision === null &&
    plan.first === "" &&
    plan.second === "" &&
    plan.shared === true &&
    plan.main === 1 &&
    plan.extra === 1 &&
    Object.keys(plan).length === 6
  );
}

function readAddresses(saved: HttpsPlan) {
  return {
    ...saved,
    first: savedAddress(saved.first),
    second: savedAddress(saved.second),
  };
}

function SavedDestinations({ plan }: { plan: HttpsPlan }) {
  const principal = plan.main === 1 ? plan.first : plan.second;
  const independent = plan.extra === 1 ? plan.first : plan.second;
  const origin = URL.parse(principal)?.origin;
  const sameOrigin = origin && origin === URL.parse(independent)?.origin;
  return (
    <div
      className="https-saved"
      role="group"
      aria-label="Destinos HTTPS salvos"
    >
      <div className="row">
        <strong>Destinos HTTPS salvos</strong>
        <span>Ativação pendente</span>
      </div>
      <div>
        Estes endereços são dos scripts. Defina o destino da página em Proteção
        e o de cada CTA em Conversões.
      </div>
      <dl>
        <div>
          <dt>Principal</dt>
          <dd>{principal || "Endereço inválido"}</dd>
        </div>
        <div>
          <dt>Independente</dt>
          <dd>{independent || "Endereço inválido"}</dd>
        </div>
      </dl>
      {plan.first && plan.second ? (
        <p>
          Para ativar o HTTPS, ainda é preciso distribuir os scripts, habilitar
          o recebimento de eventos e testar em um site autorizado.
        </p>
      ) : (
        <p>Corrija os endereços salvos inválidos nos campos em branco.</p>
      )}
      {sameOrigin && (
        <p>
          Os destinos salvos têm a mesma origem. Se ela ficar indisponível,
          ambos os scripts poderão falhar após a ativação.
        </p>
      )}
    </div>
  );
}

export function HttpsEditor({
  path,
  csrf,
  archived,
  busy,
  request,
  run,
}: {
  path: string;
  csrf: string;
  archived: boolean;
  busy: boolean;
  request: (path: string, options?: RequestInit) => Promise<unknown>;
  run: (action: () => Promise<void>) => Promise<void>;
}) {
  const [draft, setDraft] = useState<HttpsPlan | null>(null);
  const [persisted, setPersisted] = useState<HttpsPlan | null>(null);
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState<HttpsFieldError | null>(null);
  const [conflict, setConflict] = useState<"retry" | "choose" | null>(null);
  const conflictTitle = useRef<HTMLHeadingElement>(null);
  const focusConflict = useRef(false);
  const errorId = useId();
  const first = useRef<HTMLInputElement>(null);
  const second = useRef<HTMLInputElement>(null);
  const pendingFocus = useRef(false);
  useEffect(() => {
    if (!pendingFocus.current || busy || archived || !error) return;
    pendingFocus.current = false;
    const target = error.field === "second" ? second : first;
    target.current?.focus();
  }, [busy, archived, error]);

  useEffect(() => {
    if (busy || archived || !conflict || !focusConflict.current) return;
    focusConflict.current = false;
    conflictTitle.current?.focus();
  }, [busy, archived, conflict]);

  async function compareSaved() {
    if (archived) return;
    try {
      const latest = (await request(path)) as HttpsPlan;
      // Check the raw response before invalid legacy addresses become empty strings.
      if (
        !isInitialPlan(latest) &&
        (typeof latest.revision !== "string" || !latest.revision.trim())
      )
        throw Error("Versão salva indisponível.");
      setPersisted(readAddresses(latest));
      setConflict("choose");
    } catch (cause) {
      setConflict("retry");
      throw cause;
    } finally {
      focusConflict.current = true;
    }
  }

  function resolveConflict(keepDraft: boolean) {
    if (busy || archived || conflict !== "choose" || !draft || !persisted)
      return;
    setDraft(
      keepDraft ? { ...draft, revision: persisted.revision } : persisted,
    );
    setChanged(keepDraft);
    setConflict(null);
    first.current?.focus();
  }

  function persist(data?: HttpsPlan) {
    if (busy || conflict || (archived && data)) return;
    pendingFocus.current = false;
    setError(null);
    void run(async () => {
      try {
        const saved = (await request(
          path,
          data
            ? {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "X-CSRF-Token": csrf,
                },
                body: JSON.stringify(data),
              }
            : undefined,
        )) as HttpsPlan;
        const plan = readAddresses(saved);
        setPersisted(plan.revision ? plan : null);
        setDraft(plan);
        setChanged(false);
      } catch (cause) {
        if (data && cause instanceof HttpsPlanConflict) {
          await compareSaved();
          return;
        }
        if (data && cause instanceof HttpsFieldError) {
          pendingFocus.current = true;
          setError(cause);
        }
        throw cause;
      }
    });
  }
  function update(values: Partial<HttpsPlan>) {
    if (draft) {
      setDraft({ ...draft, ...values });
      setChanged(true);
    }
  }
  function select(field: "main" | "extra", label: string) {
    if (!draft) return null;
    return (
      <label>
        {label}
        <select
          value={draft[field]}
          onChange={(e) => {
            const next = Number(e.target.value);
            update(
              draft.shared ? { main: next, extra: next } : { [field]: next },
            );
          }}
        >
          {[draft.first, draft.second].map((url, i) => (
            <option key={i} value={i + 1}>
              Destino {i + 1}
              {url ? " · " + url : ""}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <section className="https-plan" aria-label="Homologação HTTPS">
      <div className="row">
        <strong>Homologação HTTPS</strong>
        <button
          type="button"
          disabled={busy || !!conflict}
          onClick={() => persist()}
        >
          {draft ? "Recarregar cadastro" : "Configurar endereços"}
        </button>
      </div>
      {persisted?.revision && conflict !== "retry" && (
        <SavedDestinations plan={persisted} />
      )}
      {conflict && (
        <div
          className="https-saved"
          role="group"
          aria-label="Conflito de endereços HTTPS"
        >
          <h4 ref={conflictTitle} tabIndex={-1}>
            Cadastro alterado em outra sessão.
          </h4>
          {conflict === "choose" && persisted ? (
            <>
              {persisted.revision === null ? (
                <>
                  <p>Não há mais cadastro salvo.</p>
                  <p>
                    Usar a versão salva limpa o formulário. Se mantiver o
                    rascunho, clique em Salvar endereços para criar o cadastro.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    Compare os dados salvos com seu rascunho no formulário. Usar
                    a versão salva descarta suas alterações. Se mantiver o
                    rascunho, você ainda precisará salvá-lo.
                  </p>
                  <dl>
                    <div>
                      <dt>Endereço 1 salvo</dt>
                      <dd>{persisted.first || "Endereço inválido"}</dd>
                    </div>
                    <div>
                      <dt>Endereço 2 salvo</dt>
                      <dd>{persisted.second || "Endereço inválido"}</dd>
                    </div>
                  </dl>
                  <p>
                    {persisted.shared
                      ? "Mesmo destino para ambos"
                      : "Um destino por script"}{" "}
                    · Principal {persisted.main} · Independente{" "}
                    {persisted.extra}
                  </p>
                </>
              )}
              <div className="row">
                <button
                  type="button"
                  disabled={busy || archived}
                  onClick={() => resolveConflict(false)}
                >
                  Usar versão salva
                </button>
                <button
                  type="button"
                  disabled={busy || archived}
                  onClick={() => resolveConflict(true)}
                >
                  Manter meu rascunho
                </button>
              </div>
            </>
          ) : (
            <>
              <p>
                Não foi possível consultar a versão salva. Seu rascunho foi
                preservado.
              </p>
              <button
                type="button"
                disabled={busy || archived}
                onClick={() => void run(compareSaved)}
              >
                Consultar novamente
              </button>
            </>
          )}
        </div>
      )}
      {draft && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            persist(draft);
          }}
        >
          <p>
            Cadastre dois endereços próprios. O kit local continua usando o
            laboratório. Nenhum dado será enviado a esses endereços.
          </p>
          <fieldset disabled={busy || archived}>
            <legend>Destinos para homologação</legend>
            {error && <p id={errorId}>{error.message}</p>}
            {(["first", "second"] as const).map((field, i) => (
              <label key={field}>
                Endereço HTTPS {i + 1}
                <input
                  ref={field === "first" ? first : second}
                  aria-invalid={error?.affects(field) || undefined}
                  aria-describedby={error?.affects(field) ? errorId : undefined}
                  type="url"
                  required
                  maxLength={512}
                  placeholder="https://"
                  autoComplete="off"
                  value={draft[field]}
                  onChange={(e) => {
                    if (error?.affects(field)) setError(null);
                    update({ [field]: e.target.value });
                  }}
                />
              </label>
            ))}
            <label>
              Distribuição dos scripts
              <select
                value={draft.shared ? "shared" : "individual"}
                onChange={(e) =>
                  update({
                    shared: e.target.value === "shared",
                    extra:
                      e.target.value === "shared" ? draft.main : draft.extra,
                  })
                }
              >
                <option value="shared">Mesmo destino para ambos</option>
                <option value="individual">Um destino por script</option>
              </select>
            </label>
            {select(
              "main",
              draft.shared ? "Destino compartilhado" : "Destino do principal",
            )}
            {!draft.shared && select("extra", "Destino do independente")}
            {!archived && (
              <button className="primary" disabled={!changed || !!conflict}>
                Salvar endereços
              </button>
            )}
          </fieldset>
          <p role="status">
            {changed
              ? "Alterações ainda não salvas."
              : draft.revision
                ? "Cadastro salvo · ativação HTTPS pendente."
                : "Nenhum endereço cadastrado."}
          </p>
        </form>
      )}
    </section>
  );
}
