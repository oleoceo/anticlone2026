import { useState } from "react";
import type { ProjectDetails } from "../admin/details.js";

type Origin = { path: string | null; id: string; origin: string };
export function Origins({
  project,
  csrf,
  busy,
  run,
  request,
}: {
  project: ProjectDetails;
  csrf: string;
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
  request: (path: string, options?: RequestInit) => Promise<unknown>;
}) {
  const [items, setItems] = useState<Origin[] | null>(null);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<Origin | null>(null);
  const [index, setIndex] = useState(0);
  const [scope, setScope] = useState("");
  const size = 25;
  function jump(to: number) {
    setIndex(to);
    setPending(null);
  }
  const base = "/projects/" + project.id + "/origins";
  const paths = "/projects/" + project.id + "/authorized-paths";
  const headers = { "Content-Type": "application/json", "X-CSRF-Token": csrf };
  async function load(focus?: string) {
    setPending(null);
    const next = (await request(
      "/projects/" + project.id + "/authorizations",
    )) as Origin[];
    setItems(next);
    const target = focus
      ? Math.floor(
          next.findIndex((item) => item.origin + (item.path ?? "") === focus) /
            size,
        )
      : index;
    jump(Math.max(0, Math.min(target, Math.ceil(next.length / size) - 1)));
  }
  return (
    <section className="activity" aria-label="Origens autorizadas">
      <div className="row">
        <h2 tabIndex={-1} id="section-origins">
          Origens autorizadas
        </h2>
        <button disabled={busy} onClick={() => run(load)}>
          {items ? "Atualizar origens" : "Ver origens"}
        </button>
      </div>
      <p>Principal · {project.originalOrigin}</p>
      {items && (
        <>
          <p>
            A origem inteira inclui todos os caminhos. Uma autorização
            específica só vale para eventos que informam o caminho exato. O
            motor continua recebendo eventos e preserva o histórico.
          </p>
          {!project.archived && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  await request(scope ? paths : base, {
                    method: "POST",
                    headers,
                    body: JSON.stringify({
                      origin: input.trim(),
                      ...(scope ? { path: scope } : {}),
                    }),
                  });
                  setInput("");
                  await load(input.trim() + scope);
                });
              }}
            >
              <label>
                Origem adicional
                <input
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  disabled={busy}
                  required
                  placeholder="http://127.0.0.1:4331"
                />
              </label>
              <p>
                Use http://127.0.0.1 com porta de 1 a 65535, exceto 80. Não
                inclua caminhos ou barra final.
              </p>
              <div className="range">
                <label>
                  Escopo da autorização
                  <select
                    disabled={busy}
                    value={scope}
                    onChange={(e) => setScope(e.target.value)}
                  >
                    <option value="">Origem inteira</option>
                    <option value="/">Somente /</option>
                    <option value="/vendas">Somente /vendas</option>
                  </select>
                </label>
                <button disabled={busy}>
                  {scope ? "Autorizar caminho" : "Autorizar origem"}
                </button>
              </div>
            </form>
          )}
          {!items.length && <p>Nenhuma origem adicional.</p>}
          {items.length > size && (
            <div className="row">
              <button
                disabled={busy || index === 0}
                onClick={() => jump(index - 1)}
              >
                Origens anteriores
              </button>
              <span>
                Página {index + 1} de {Math.ceil(items.length / size)}
              </span>
              <button
                disabled={busy || (index + 1) * size >= items.length}
                onClick={() => jump(index + 1)}
              >
                Próximas origens
              </button>
            </div>
          )}
          {items.slice(index * size, (index + 1) * size).map((item) => (
            <article key={item.id}>
              <code>
                {item.origin}
                {item.path}
              </code>
              <p>{item.path ? "Caminho exato" : "Origem inteira"}</p>
              {!project.archived &&
                (pending?.id === item.id ? (
                  <>
                    <p>
                      Revogar esta autorização? As demais regras continuam
                      valendo.
                    </p>
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await request(
                            (item.path ? paths : base) +
                              "/" +
                              item.id +
                              "/remove",
                            {
                              method: "POST",
                              headers,
                              body: "{}",
                            },
                          );
                          await load();
                        })
                      }
                    >
                      Confirmar revogação
                    </button>
                    <button disabled={busy} onClick={() => setPending(null)}>
                      Manter autorização
                    </button>
                  </>
                ) : (
                  <button disabled={busy} onClick={() => setPending(item)}>
                    {item.path ? "Revogar caminho" : "Revogar origem"}
                  </button>
                ))}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
