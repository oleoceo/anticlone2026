import type { CtaDiscovery } from "../admin/cta-discovery.js";
import { useEffect, useId, useRef, useState } from "react";
import type { Cta, CtaPath } from "../admin/page-ctas.js";

export class StaleCta extends Error {}

type Props = {
  path: string;
  archived: boolean;
  busy: boolean;
  csrf: string;
  request: (path: string, options?: RequestInit) => Promise<unknown>;
  run: (action: () => Promise<void>) => Promise<void>;
};

type Draft = {
  source: CtaPath;
  name: string;
  destination: CtaPath;
  revision: string | null;
};

const CTA_PATHS: readonly CtaPath[] = [
  "/checkout",
  "/checkout/basico",
  "/checkout/premium",
];

function emptyDraft(): Draft {
  return {
    source: CTA_PATHS[0],
    name: "",
    destination: CTA_PATHS[0],
    revision: null,
  };
}

function isCtaPath(value: unknown): value is CtaPath {
  return (
    value === "/checkout" ||
    value === "/checkout/basico" ||
    value === "/checkout/premium"
  );
}

function parseDiscovery(value: unknown): CtaDiscovery | null {
  if (!value || typeof value !== "object") return null;
  const { checkedAt, links } = value as CtaDiscovery;
  if (!Array.isArray(links) || links.length > CTA_PATHS.length) return null;
  if (checkedAt === null)
    return links.length === 0 ? { checkedAt, links } : null;
  if (
    typeof checkedAt !== "string" ||
    !Number.isFinite(Date.parse(checkedAt)) ||
    new Date(checkedAt).toISOString() !== checkedAt
  )
    return null;
  const seen = new Set<CtaPath>();
  for (const item of links) {
    if (
      !item ||
      !isCtaPath(item.source) ||
      seen.has(item.source) ||
      !Number.isSafeInteger(item.count) ||
      item.count < 1
    )
      return null;
    seen.add(item.source);
  }
  return { checkedAt, links };
}

function parseCta(value: unknown): Cta {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Configuração de CTA inválida.");
  }
  const row = value as Record<string, unknown>;
  const { id, revision, source, destination, name } = row;
  if (
    typeof id !== "string" ||
    !id.trim() ||
    typeof revision !== "string" ||
    !revision.trim() ||
    !isCtaPath(source) ||
    !isCtaPath(destination) ||
    typeof name !== "string" ||
    !name.trim()
  ) {
    throw new Error("Configuração de CTA inválida.");
  }
  return { id, revision, source, destination, name };
}

function sortBySource(items: readonly Cta[]): Cta[] {
  return [...items].sort((a, b) =>
    a.source < b.source ? -1 : a.source > b.source ? 1 : 0,
  );
}

function parseCtaList(value: unknown): Cta[] {
  if (!Array.isArray(value)) {
    throw new Error("Configuração de CTA inválida.");
  }
  return sortBySource(value.map(parseCta));
}

function upsertCta(items: readonly Cta[], saved: Cta): Cta[] {
  const remaining = items.filter(
    (item) => item.id !== saved.id && item.source !== saved.source,
  );
  return sortBySource([...remaining, saved]);
}

function normalizeName(raw: string): string | null {
  const trimmed = raw.trim();
  const length = [...trimmed].length;
  if (length < 1 || length > 80 || trimmed.includes("\0")) return null;
  return trimmed;
}

export function PageCtas({ path, archived, busy, csrf, request, run }: Props) {
  const prefix = useId();
  const [state, setState] = useState<{
    path: string;
    items: Cta[];
    discovery: CtaDiscovery | null;
    draft: Draft;
    stale: boolean;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    path: string;
    text: string;
  } | null>(null);
  const [statusTick, setStatusTick] = useState(0);
  const activePath = useRef(path);
  activePath.current = path;
  const status = useRef<HTMLParagraphElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const focusGoal = useRef<"status" | "name" | string | null>(null);

  const current = state?.path === path ? state : null;
  const notice = feedback?.path === path ? feedback.text : "";

  useEffect(() => {
    if (busy || !focusGoal.current) return;
    const goal = focusGoal.current;
    focusGoal.current = null;
    if (goal === "status") {
      status.current?.focus();
    } else if (goal === "name") {
      nameField.current?.focus();
    } else {
      document.getElementById(goal)?.focus();
    }
  }, [busy, notice, statusTick]);

  const validName = current ? normalizeName(current.draft.name) : null;
  const editing = current !== null && current.draft.revision !== null;
  const locked = archived || (current?.stale ?? false) || busy;

  function patchDraft(patch: Partial<Draft>) {
    if (locked || !current) return;
    setFeedback({ path, text: "" });
    setState((prev) =>
      prev && prev.path === path
        ? { ...prev, draft: { ...prev.draft, ...patch } }
        : prev,
    );
  }

  function load() {
    if (busy) return;
    const requestedPath = path;
    void run(async () => {
      setFeedback({ path: requestedPath, text: "" });
      try {
        const items = parseCtaList(await request(requestedPath));
        const discovery = parseDiscovery(
          await request(requestedPath + "/discovery"),
        );
        if (activePath.current !== requestedPath) return;
        setState({
          path: requestedPath,
          items,
          discovery,
          draft: emptyDraft(),
          stale: false,
        });
        setFeedback({ path: requestedPath, text: "CTAs carregados." });
      } catch (error) {
        if (activePath.current !== requestedPath) return;
        setFeedback({
          path: requestedPath,
          text: "Não foi possível carregar os CTAs.",
        });
        throw error;
      } finally {
        if (activePath.current === requestedPath) {
          focusGoal.current = "status";
          setStatusTick((tick) => tick + 1);
        }
      }
    });
  }

  function save() {
    if (busy || archived || !current || current.stale || validName === null) {
      return;
    }
    const requestedPath = path;
    const payload = JSON.stringify({
      source: current.draft.source,
      name: validName,
      destination: current.draft.destination,
      revision: current.draft.revision,
    });
    void run(async () => {
      setFeedback({ path: requestedPath, text: "" });
      try {
        const saved = parseCta(
          await request(requestedPath, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-CSRF-Token": csrf,
            },
            body: payload,
          }),
        );
        if (activePath.current !== requestedPath) return;
        setState((prev) =>
          prev && prev.path === requestedPath
            ? {
                path: requestedPath,
                discovery: prev.discovery,
                items: upsertCta(prev.items, saved),
                draft: emptyDraft(),
                stale: false,
              }
            : prev,
        );
        setFeedback({
          path: requestedPath,
          text: "CTA salvo. O link da página continua inalterado.",
        });
      } catch (error) {
        if (activePath.current !== requestedPath) return;
        if (error instanceof StaleCta) {
          setState((prev) =>
            prev && prev.path === requestedPath
              ? { ...prev, stale: true }
              : prev,
          );
          setFeedback({
            path: requestedPath,
            text:
              error.message ||
              "CTA alterado em outra sessão. Recarregue os CTAs antes de salvar.",
          });
          return;
        }
        setFeedback({
          path: requestedPath,
          text: "Gravação não confirmada. Confira a mensagem e recarregue os CTAs.",
        });
        throw error;
      } finally {
        if (activePath.current === requestedPath) {
          focusGoal.current = "status";
          setStatusTick((tick) => tick + 1);
        }
      }
    });
  }

  function startEdit(item: Cta) {
    if (locked || !current) return;
    setFeedback({ path, text: "" });
    setState((prev) =>
      prev && prev.path === path
        ? {
            ...prev,
            draft: {
              source: item.source,
              name: item.name,
              destination: item.destination,
              revision: item.revision,
            },
          }
        : prev,
    );
    focusGoal.current = "name";
    setStatusTick((tick) => tick + 1);
  }

  function cancelEdit() {
    if (busy || !current) return;
    const editedItem = current.items.find(
      (item) => item.revision === current.draft.revision,
    );
    setFeedback({ path, text: "" });
    setState((prev) =>
      prev && prev.path === path ? { ...prev, draft: emptyDraft() } : prev,
    );
    focusGoal.current = editedItem ? `${prefix}-edit-${editedItem.id}` : "name";
    setStatusTick((tick) => tick + 1);
  }

  return (
    <section aria-label="CTAs da página">
      <h3>CTAs da página</h3>
      <button
        type="button"
        aria-describedby={"page-path-" + path.split("/").at(-2)}
        disabled={busy}
        onClick={load}
      >
        {current ? "Recarregar CTAs" : "Ver CTAs"}
      </button>
      <p ref={status} role="status" tabIndex={-1}>
        {notice}
      </p>
      {current && (
        <>
          <p>
            Escolha o destino de cada link. A aba Proteção controla se o
            redirecionamento de CTA está habilitado e quais visitas participam.
          </p>
          <section aria-label="Links detectados no original">
            <h4>Links detectados no original</h4>
            {!current.discovery ? (
              <p className="warning">
                Consulta indisponível. Recarregue os CTAs.
              </p>
            ) : !current.discovery.checkedAt ? (
              <p>
                Abra esta página no laboratório original e recarregue os CTAs
                para consultar os links.
              </p>
            ) : (
              <>
                <p>
                  Última leitura ·{" "}
                  <time dateTime={current.discovery.checkedAt}>
                    {current.discovery.checkedAt
                      .replace("T", " ")
                      .replace("Z", " UTC")}
                  </time>
                </p>
                {current.discovery.links.length === 0 && (
                  <p>Nenhum link de checkout reconhecido.</p>
                )}
                {current.discovery.links.map(({ source, count }, index) => {
                  const description = prefix + "-source-" + index;
                  const mapped = current.items.find(
                    (item) => item.source === source,
                  );
                  return (
                    <div key={source} className="row">
                      <code id={description}>
                        {source} · {count}{" "}
                        {count === 1 ? "ocorrência" : "ocorrências"}
                      </code>
                      {mapped ? (
                        <>
                          <span>Mapeado</span>
                          <code>→ {mapped.destination}</code>
                          {!archived && (
                            <button
                              type="button"
                              disabled={locked || editing}
                              aria-describedby={description}
                              onClick={() => startEdit(mapped)}
                            >
                              Alterar destino
                            </button>
                          )}
                        </>
                      ) : archived ? (
                        <span>Sem mapeamento</span>
                      ) : (
                        <button
                          type="button"
                          disabled={locked || editing}
                          aria-describedby={description}
                          onClick={() => {
                            patchDraft({ source });
                            setFeedback({
                              path,
                              text:
                                "Link selecionado · " +
                                source +
                                ". Confira o destino oficial antes de salvar.",
                            });
                            focusGoal.current = "name";
                            setStatusTick((t) => t + 1);
                          }}
                        >
                          Usar link
                        </button>
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </section>
          {archived ? (
            <p>Somente leitura. Projeto ou página arquivada.</p>
          ) : (
            <fieldset disabled={locked}>
              <legend>{editing ? "Editar CTA" : "Cadastrar CTA"}</legend>
              <div className="range">
                <label>
                  Link da página
                  <select
                    disabled={locked || editing}
                    value={current.draft.source}
                    onChange={(event) => {
                      const raw = event.target.value;
                      if (isCtaPath(raw)) patchDraft({ source: raw });
                    }}
                  >
                    {CTA_PATHS.map((ctaPath) => (
                      <option key={ctaPath} value={ctaPath}>
                        {ctaPath}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Nome do CTA
                <input
                  ref={nameField}
                  type="text"
                  disabled={locked}
                  value={current.draft.name}
                  onChange={(event) => {
                    patchDraft({ name: event.target.value });
                  }}
                />
              </label>
              <p>Use de 1 a 80 caracteres.</p>
              {current.draft.name.length > 0 && validName === null && (
                <p className="warning">Informe um nome de 1 a 80 caracteres.</p>
              )}
              <div className="range">
                <label>
                  Destino oficial
                  <select
                    disabled={locked}
                    value={current.draft.destination}
                    onChange={(event) => {
                      const raw = event.target.value;
                      if (isCtaPath(raw)) patchDraft({ destination: raw });
                    }}
                  >
                    {CTA_PATHS.map((ctaPath) => (
                      <option key={ctaPath} value={ctaPath}>
                        {ctaPath}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {current.stale && (
                <p className="warning">
                  Conflito detectado. Recarregar CTAs atualiza a lista e
                  descarta o rascunho.
                </p>
              )}
              <div className="row">
                <button
                  type="button"
                  disabled={busy || current.stale || validName === null}
                  onClick={save}
                >
                  Salvar CTA
                </button>
                {editing && !current.stale && (
                  <button type="button" disabled={busy} onClick={cancelEdit}>
                    Cancelar edição
                  </button>
                )}
              </div>
            </fieldset>
          )}
          {current.items.length === 0 ? (
            <p>Nenhum CTA cadastrado.</p>
          ) : (
            current.items.map((item) => (
              <article key={item.id}>
                <div className="row">
                  <b id={`${prefix}-cta-${item.id}`}>{item.name}</b>
                  {!archived && (
                    <button
                      id={`${prefix}-edit-${item.id}`}
                      type="button"
                      disabled={locked}
                      aria-describedby={`${prefix}-cta-${item.id} ${prefix}-src-${item.id}`}
                      onClick={() => startEdit(item)}
                    >
                      Editar CTA
                    </button>
                  )}
                </div>
                <code id={`${prefix}-src-${item.id}`}>
                  Link · {item.source} → Destino · {item.destination}
                </code>
              </article>
            ))
          )}
        </>
      )}
    </section>
  );
}
