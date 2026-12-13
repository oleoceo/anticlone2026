import { useState } from "react";
import type { Page } from "../admin/pages.js";
import type { ProjectDetails } from "../admin/details.js";

export function Pages({
  project,
  request,
  busy,
  run,
  csrf,
}: {
  project: ProjectDetails;
  request: (path: string, options?: RequestInit) => Promise<unknown>;
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
  csrf: string;
}) {
  const [pages, setPages] = useState<Page[] | null>(null);
  const [saved, setSaved] = useState("");
  const endpoint = "/projects/" + project.id + "/pages";
  async function load() {
    setPages((await request(endpoint)) as Page[]);
  }
  return (
    <section aria-label="Páginas originais" className="activity">
      <div className="row">
        <h2>Páginas originais</h2>
        <button
          disabled={busy}
          onClick={() =>
            run(async () => {
              setSaved("");
              await load();
            })
          }
        >
          {pages ? "Atualizar páginas" : "Ver páginas"}
        </button>
      </div>
      <p>
        O catálogo reúne cadastros manuais e páginas servidas pelo original do
        laboratório. Uma resposta do servidor não confirma a execução dos
        scripts.
      </p>
      {pages && (
        <>
          {!project.archived && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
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
          {!pages.length && <p>Nenhuma página cadastrada.</p>}
          {pages.map((item) => (
            <article key={item.id}>
              <b>{item.path}</b>
              <code>
                {project.originalOrigin}
                {item.path}
              </code>
              <code>{item.id}</code>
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
            </article>
          ))}
        </>
      )}
    </section>
  );
}
