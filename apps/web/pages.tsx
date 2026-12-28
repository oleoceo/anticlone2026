import "./conversion-inventory.css";
import { PageCtas } from "./page-ctas.js";
import { useState, useEffect, useRef } from "react";
import type { Page } from "../admin/pages.js";
import type { ProjectDetails } from "../admin/details.js";

export class PageConflict extends Error {}
export function Pages({
  linksRequest,
  linked,
  remove,
  refreshProject,
  onArchive,
  project,
  request,
  busy,
  run,
  csrf,
}: {
  linksRequest: number;
  linked: boolean;
  remove?: (id: string, revision: string) => Promise<boolean>;
  refreshProject: () => Promise<boolean>;
  onArchive: (item: Pick<Page, "id" | "archived">) => void;
  project: ProjectDetails;
  request: (path: string, options?: RequestInit) => Promise<unknown>;
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
  csrf: string;
}) {
  const [pages, setPages] = useState<Page[] | null>(null);
  const [saved, setSaved] = useState("");
  const [deleting, setDeleting] = useState<Page | null>(null);
  const [uuid, setUuid] = useState("");
  function clearDelete() {
    setDeleting(null);
    setUuid("");
  }
  const [confirm, setConfirm] = useState<Page | null>(null);
  function restoreHeading() {
    if (!document.activeElement?.closest('[role="tablist"]')) {
      document.getElementById("section-pages")?.focus();
    }
  }
  const returnTo = useRef<string | null>(null);
  useEffect(() => {
    if (returnTo.current && !confirm && !deleting && !busy) {
      if (!document.activeElement?.closest('[role="tablist"]'))
        document.getElementById(returnTo.current)?.focus();
      returnTo.current = null;
    }
  }, [confirm, busy, deleting]);
  const [draft, setDraft] = useState<{
    id: string;
    revision: string;
    name: string;
  } | null>(null);
  const current = pages?.find((p) => p.id === draft?.id);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const query = search.trim().normalize("NFC").toLowerCase();
  const results = pages?.filter((item) => {
    if (filter === "archived" && !item.archived) return false;
    if (filter === "manual" && item.served) return false;
    if (filter === "served" && !item.served) return false;
    return (
      !query ||
      (item.name ?? "").toLowerCase().includes(query) ||
      (project.originalOrigin + item.path).toLowerCase().includes(query) ||
      item.id.toLowerCase().includes(query)
    );
  });
  const matching = new Set(results);
  const endpoint = "/projects/" + project.id + "/pages";
  async function load() {
    setPages((await request(endpoint)) as Page[]);
    setConfirm(null);
    clearDelete();
  }
  const [inventory, setInventory] = useState(false);
  const [choice, setChoice] = useState("");
  const chosen =
    pages?.length === 1 ? pages[0] : pages?.find((p) => p.id === choice);
  const seenLinks = useRef(0);
  const focusPicker = useRef(false);
  function openInventory() {
    if (draft || confirm || deleting) {
      restoreHeading();
      return;
    }
    focusPicker.current = true;
    setInventory(true);
    if (!pages) void run(load);
  }
  useEffect(() => {
    if (focusPicker.current && inventory && !busy) {
      focusPicker.current = false;
      (
        document.getElementById("conversion-page") ??
        document.getElementById("section-pages")
      )?.focus();
    }
  }, [inventory, busy]);

  useEffect(() => {
    if (!linksRequest || seenLinks.current === linksRequest || busy) return;
    seenLinks.current = linksRequest;
    openInventory();
  }, [linksRequest, busy]);
  function togglePause(item: Page) {
    if (busy || project.archived || item.archived) return;
    void run(async () => {
      setSaved("");
      returnTo.current = "pause-" + item.id;
      try {
        const result = (await request(endpoint + "/" + item.id + "/pause", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({
            revision: item.revision,
            paused: !item.paused,
          }),
        })) as Pick<Page, "id" | "revision" | "paused">;
        setPages(
          (old) =>
            old?.map((p) => (p.id === result.id ? { ...p, ...result } : p)) ??
            null,
        );
      } catch (error) {
        if (error instanceof PageConflict) {
          returnTo.current = "section-pages";
          setPages(null);
          if (!(await refreshProject())) await load();
        }
        throw error;
      }
    });
  }
  return (
    <section aria-label="Páginas originais" className="activity">
      <div className="row">
        <h2 tabIndex={-1} id="section-pages">
          {inventory ? "Conversões do projeto" : "Páginas originais"}
        </h2>
        {inventory ? (
          <button
            disabled={busy}
            onClick={() => {
              setInventory(false);
              document.getElementById("section-pages")?.focus();
            }}
          >
            Gerenciar páginas
          </button>
        ) : (
          <>
            <button
              className="primary"
              disabled={busy || !!draft || !!confirm || !!deleting}
              onClick={openInventory}
            >
              Ver conversões
            </button>
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  setSaved("");
                  clearDelete();
                  await load();
                })
              }
            >
              {pages ? "Atualizar páginas" : "Ver páginas"}
            </button>
          </>
        )}
      </div>
      {inventory ? (
        <div className="conversion-picker">
          {pages?.length ? (
            <>
              <label>
                Página original
                <select
                  id="conversion-page"
                  disabled={busy}
                  value={chosen?.id ?? ""}
                  onChange={(e) => setChoice(e.target.value)}
                >
                  {pages.length > 1 && (
                    <option value="">Escolha uma página</option>
                  )}
                  {pages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name ? p.name + " · " : ""}
                      {p.path}
                      {p.archived ? " (arquivada)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              {chosen ? (
                <code>
                  {project.originalOrigin}
                  {chosen.path}
                </code>
              ) : (
                <p>
                  Selecione a página para ver suas ofertas e os destinos de cada
                  link.
                </p>
              )}
            </>
          ) : busy ? (
            <p>Carregando páginas…</p>
          ) : pages ? (
            <p>
              Nenhuma página cadastrada. Abra “Gerenciar páginas” para cadastrar
              a primeira.
            </p>
          ) : (
            <button onClick={openInventory}>Tentar novamente</button>
          )}
        </div>
      ) : (
        <p>
          Abra o catálogo e escolha “Ver CTAs” na página desejada para conferir
          o destino de cada oferta. O catálogo inclui páginas manuais e servidas
          pelo original. Uma resposta do servidor não confirma a execução dos
          scripts.
        </p>
      )}
      {pages && results && (
        <>
          <div hidden={inventory}>
            {!project.archived && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  clearDelete();
                  const form = event.currentTarget;
                  const path = new FormData(form).get("path");
                  void run(async () => {
                    setSaved("");
                    const entry = (await request(endpoint, {
                      method: "POST",
                      headers: {
                        "Content-Type": "application/json",
                        "X-CSRF-Token": csrf,
                      },
                      body: JSON.stringify({ path }),
                    })) as Page;
                    setSaved(entry.path);
                    form.reset();
                    clearDelete();
                    await load();
                  });
                }}
              >
                <label>
                  Caminho da página
                  <input
                    name="path"
                    disabled={busy}
                    required
                    placeholder="/vendas"
                    aria-describedby="page-hint"
                  />
                </label>
                <p id="page-hint">
                  Use / ou um caminho de até 256 caracteres com letras, números,
                  hífen, ponto e sublinhado. Não inclua domínio, parâmetros ou
                  fragmentos. A barra final diferencia páginas.
                </p>
                <button disabled={busy}>Cadastrar página</button>
              </form>
            )}
            {saved && <p role="status">Caminho registrado · {saved}</p>}
            {draft && current && !project.archived && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (current.archived || current.revision !== draft.revision)
                    return;
                  void run(async () => {
                    const updated = (await request(
                      endpoint + "/" + draft.id + "/edit",
                      {
                        method: "POST",
                        headers: {
                          "Content-Type": "application/json",
                          "X-CSRF-Token": csrf,
                        },
                        body: JSON.stringify({
                          name: draft.name,
                          revision: draft.revision,
                        }),
                      },
                    )) as Pick<Page, "id" | "revision" | "name">;
                    setPages(
                      (old) =>
                        old?.map((p) =>
                          p.id === updated.id ? { ...p, ...updated } : p,
                        ) ?? null,
                    );
                    setDraft(null);
                  });
                }}
              >
                <h3>Editar nome de página</h3>
                <code>{current.path}</code>
                <label>
                  Nome da página
                  <input
                    disabled={busy}
                    value={draft.name}
                    onChange={(event) =>
                      setDraft({ ...draft, name: event.target.value })
                    }
                  />
                </label>
                <p>Até 80 caracteres. Deixe em branco para remover o nome.</p>
                {current.archived ? (
                  <p>Página arquivada. A edição está suspensa.</p>
                ) : current.revision !== draft.revision ? (
                  <>
                    <p>Nome atual · {current.name ?? "Sem nome"}</p>
                    <button
                      disabled={busy}
                      type="button"
                      onClick={() =>
                        setDraft({ ...draft, revision: current.revision })
                      }
                    >
                      Manter meu rascunho
                    </button>
                  </>
                ) : (
                  <button disabled={busy}>Salvar nome</button>
                )}
                <button
                  disabled={busy}
                  type="button"
                  onClick={() => setDraft(null)}
                >
                  Cancelar edição de nome
                </button>
              </form>
            )}
            <div className="range">
              <label>
                Buscar páginas
                <input
                  type="search"
                  placeholder="Nome, caminho, URL ou UUID"
                  value={search}
                  onChange={(event) => {
                    setConfirm(null);
                    clearDelete();
                    setSearch(event.target.value);
                  }}
                />
              </label>
              <label>
                Filtrar páginas
                <select
                  value={filter}
                  onChange={(event) => {
                    setConfirm(null);
                    clearDelete();
                    setFilter(event.target.value);
                  }}
                >
                  <option value="all">Todas</option>
                  <option value="archived">Arquivadas</option>
                  <option value="manual">Cadastro manual</option>
                  <option value="served">Resposta do original</option>
                </select>
              </label>
              <button
                onClick={() => {
                  setSearch("");
                  setFilter("all");
                  setConfirm(null);
                  clearDelete();
                }}
              >
                Limpar filtros de páginas
              </button>
            </div>
            <p role="status">
              Páginas exibidas · {results.length} de {pages.length}
            </p>
            {!pages.length ? (
              <p>Nenhuma página cadastrada.</p>
            ) : !results.length ? (
              <p>Nenhuma página encontrada com esses filtros.</p>
            ) : null}
            {results.length > 0 && (
              <p>
                A pausa bloqueia as políticas de página e CTA só neste caminho.
                A coleta e os alertas continuam conforme as configurações do
                projeto.
              </p>
            )}
          </div>
          {pages.map((item) => (
            <article
              key={item.id}
              className={inventory ? "conversion-page" : undefined}
              hidden={inventory ? chosen?.id !== item.id : !matching.has(item)}
            >
              <div hidden={inventory}>
                {item.name && <h3>{item.name}</h3>}
                <div className="row">
                  <b id={"page-path-" + item.id}>{item.path}</b>
                  {!project.archived &&
                    !draft &&
                    !confirm &&
                    !deleting &&
                    !item.archived && (
                      <button
                        disabled={busy}
                        onClick={() => {
                          setSaved("");
                          setDraft({
                            id: item.id,
                            name: item.name ?? "",
                            revision: item.revision,
                          });
                        }}
                      >
                        Editar nome
                      </button>
                    )}
                </div>
                <code>
                  {project.originalOrigin}
                  {item.path}
                </code>
                <code id={"page-id-" + item.id}>{item.id}</code>
                <p
                  className={item.paused ? "warning" : undefined}
                  id={"pause-state-" + item.id}
                >
                  {item.paused
                    ? "Proteção pausada nesta página."
                    : "Sem pausa individual."}
                </p>
                {!project.archived &&
                  !item.archived &&
                  !draft &&
                  !confirm &&
                  !deleting && (
                    <button
                      type="button"
                      id={"pause-" + item.id}
                      disabled={busy}
                      aria-describedby={
                        "page-path-" + item.id + " pause-state-" + item.id
                      }
                      onClick={() => togglePause(item)}
                    >
                      {item.paused ? "Retomar proteção" : "Pausar proteção"}
                    </button>
                  )}
              </div>
              {inventory && (item.paused || item.archived) && (
                <p className="warning">
                  {item.archived
                    ? "Página arquivada. Apenas consulta."
                    : "Proteção pausada nesta página."}
                </p>
              )}
              <PageCtas
                discoveryAvailable={
                  linked && (item.path === "/" || item.path === "/vendas")
                }
                originalOrigin={project.originalOrigin}
                inventory={inventory && chosen?.id === item.id}
                path={endpoint + "/" + item.id + "/ctas"}
                archived={project.archived || item.archived}
                csrf={csrf}
                request={request}
                run={run}
                busy={busy || !!draft || !!confirm || !!deleting}
              />
              <div hidden={inventory}>
                {item.archived && <p>Página arquivada</p>}
                {linked && item.archived && (
                  <p>
                    Exclusão indisponível durante o vínculo com o laboratório
                    ativo.
                  </p>
                )}
                {remove &&
                  !project.archived &&
                  !linked &&
                  !draft &&
                  !confirm &&
                  item.archived &&
                  (deleting?.id === item.id ? (
                    <div aria-live="polite">
                      <p id="delete-page-warning" className="warning">
                        Exclusão irreversível de {project.name} · {project.id} ·{" "}
                        {project.originalOrigin}
                        {item.path} · {item.id}. A página, os incidentes
                        exclusivos e os registros deste caminho exato serão
                        apagados, inclusive os anteriores ao cadastro. Regras de
                        autorização independentes permanecem.
                      </p>
                      <label>
                        Confirmar UUID da página
                        <input
                          autoCorrect="off"
                          autoCapitalize="none"
                          value={uuid}
                          disabled={busy}
                          autoComplete="off"
                          spellCheck={false}
                          onChange={(e) => setUuid(e.target.value)}
                        />
                      </label>
                      <button
                        type="button"
                        autoFocus
                        disabled={busy}
                        aria-describedby="delete-page-warning"
                        onClick={() => {
                          returnTo.current = "delete-" + item.id;
                          clearDelete();
                        }}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={busy || uuid !== item.id}
                        aria-describedby="delete-page-warning"
                        onClick={async () => {
                          if (busy || uuid !== deleting.id) return;
                          const target = deleting;
                          clearDelete();
                          if (await remove(target.id, target.revision)) return;
                          setPages(null);
                          await run(async () => {
                            await refreshProject();
                            await load();
                            throw Error(
                              "Exclusão não confirmada. Confira a revisão, os incidentes compartilhados e as tarefas em curso antes de tentar novamente.",
                            );
                          });
                          restoreHeading();
                        }}
                      >
                        Confirmar exclusão definitiva
                      </button>
                    </div>
                  ) : (
                    !deleting && (
                      <button
                        aria-describedby={"page-id-" + item.id}
                        id={"delete-" + item.id}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setSaved("");
                          setUuid("");
                          setDeleting(item);
                        }}
                      >
                        Excluir página definitivamente
                      </button>
                    )
                  ))}
                {!project.archived &&
                  !deleting &&
                  !draft &&
                  (confirm?.id === item.id ? (
                    <div>
                      <p>
                        {item.archived
                          ? "Restaurar esta página no projeto?"
                          : "Arquivar esta página? O histórico será preservado e a descoberta deixará de atualizar as datas."}
                      </p>
                      <button
                        autoFocus
                        disabled={busy}
                        onClick={() => {
                          returnTo.current = "archive-" + item.id;
                          setConfirm(null);
                          clearDelete();
                        }}
                      >
                        Cancelar
                      </button>
                      <button
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            setConfirm(null);
                            clearDelete();
                            try {
                              const result = (await request(
                                endpoint + "/" + item.id + "/archive",
                                {
                                  method: "POST",
                                  headers: {
                                    "Content-Type": "application/json",
                                    "X-CSRF-Token": csrf,
                                  },
                                  body: JSON.stringify({
                                    revision: confirm.revision,
                                    archived: !confirm.archived,
                                  }),
                                },
                              )) as Pick<Page, "id" | "archived" | "revision">;
                              setPages(
                                (old) =>
                                  old?.map((p) =>
                                    p.id === result.id
                                      ? { ...p, ...result }
                                      : p,
                                  ) ?? null,
                              );
                              onArchive(result);
                            } catch (error) {
                              if (error instanceof PageConflict) {
                                setPages(null);
                                await refreshProject();
                                clearDelete();
                                await load();
                              }
                              throw error;
                            } finally {
                              restoreHeading();
                            }
                          })
                        }
                      >
                        {item.archived
                          ? "Confirmar restauração da página"
                          : "Confirmar arquivamento da página"}
                      </button>
                    </div>
                  ) : (
                    <button
                      disabled={busy}
                      id={"archive-" + item.id}
                      onClick={() => {
                        setSaved("");
                        setConfirm(item);
                      }}
                    >
                      {item.archived ? "Restaurar página" : "Arquivar página"}
                    </button>
                  ))}
                {item.served ? (
                  <div>
                    <p>Servida pelo original</p>
                    {(["first", "last"] as const).map((key) => (
                      <p key={key}>
                        {key === "first"
                          ? "Primeira resposta"
                          : "Última resposta"}{" "}
                        ·{" "}
                        <time dateTime={item.served![key]}>
                          {new Date(item.served![key]).toLocaleString("pt-BR")}
                        </time>
                      </p>
                    ))}
                  </div>
                ) : (
                  <p>Cadastro manual · Sem resposta registrada</p>
                )}
              </div>
            </article>
          ))}
        </>
      )}
    </section>
  );
}
