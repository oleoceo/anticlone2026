import { useState } from "react";
import type { ProjectDetails } from "../admin/details.js";

type Origin = { id: string; origin: string };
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
  const size = 25;
  function jump(to: number) {
    setIndex(to);
    setPending(null);
  }
  const base = "/projects/" + project.id + "/origins";
  const headers = { "Content-Type": "application/json", "X-CSRF-Token": csrf };
  async function load(focus?: string) {
    setPending(null);
    const next = (await request(base)) as Origin[];
    setItems(next);
    const target = focus
      ? Math.floor(next.findIndex((item) => item.origin === focus) / size)
      : index;
    jump(Math.max(0, Math.min(target, Math.ceil(next.length / size) - 1)));
  }
  return (
    <section className="activity" aria-label="Origens autorizadas">
      <div className="row">
        <h2>Origens autorizadas</h2>
        <button disabled={busy} onClick={() => run(load)}>
          {items ? "Atualizar origens" : "Ver origens"}
        </button>
      </div>
      <p>Principal · {project.originalOrigin}</p>
      {items && (
        <>
          <p>
            A autorização não habilita novas portas no laboratório. Enquanto
            estiver ativa, o motor continua recebendo eventos dessa origem e
            deixa de vinculá-los a incidentes. O histórico permanece disponível.
          </p>
          {!project.archived && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  await request(base, {
                    method: "POST",
                    headers,
                    body: JSON.stringify({ origin: input.trim() }),
                  });
                  setInput("");
                  await load(input.trim());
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
              <button disabled={busy}>Autorizar origem</button>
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
              <code>{item.origin}</code>
              {!project.archived &&
                (pending?.id === item.id ? (
                  <>
                    <p>
                      Revogar a autorização? Novos eventos da cópia controlada
                      poderão gerar incidentes.
                    </p>
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await request(base + "/" + item.id + "/remove", {
                            method: "POST",
                            headers,
                            body: "{}",
                          });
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
                    Revogar origem
                  </button>
                ))}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
