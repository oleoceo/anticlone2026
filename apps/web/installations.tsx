import { InstallationCoverage } from "./coverage.js";
import { useState } from "react";
import type { Installation, Receipt } from "../admin/installations.js";
import type { ProjectDetails } from "../admin/details.js";

export function Installations({
  project,
  csrf,
  busy,
  request,
  run,
  onCreate,
  onVerify,
}: {
  project: ProjectDetails;
  csrf: string;
  busy: boolean;
  request: (path: string, options?: RequestInit) => Promise<unknown>;
  run: (action: () => Promise<void>) => Promise<void>;
  onCreate: (entry: Installation) => void;
  onVerify: (id: string, rows: Receipt[]) => void;
}) {
  const [key, setKey] = useState("");
  const [check, setCheck] = useState<{ id: string; rows: Receipt[] } | null>(
    null,
  );
  const path = "/projects/" + project.id + "/installations";
  return (
    <section aria-label="Instalações do projeto">
      <div className="row">
        <h2>Instalações</h2>
        {!project.archived && !key && (
          <button disabled={busy} onClick={() => setKey(crypto.randomUUID())}>
            Nova instalação
          </button>
        )}
      </div>
      {!project.archived && key && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const name = String(
              new FormData(event.currentTarget).get("name"),
            ).trim();
            if ([...name].length > 80) {
              event.currentTarget.querySelector("input")?.focus();
              return;
            }
            void run(async () => {
              const entry = (await request(path, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "X-CSRF-Token": csrf,
                },
                body: JSON.stringify({
                  requestId: key,
                  name: name || undefined,
                }),
              })) as Installation;
              onCreate(entry);
              setKey("");
            });
          }}
        >
          <label>
            Nome da instalação (opcional)
            <input
              name="name"
              disabled={busy}
              placeholder="Ex. Página da oferta"
              onInput={(e) =>
                e.currentTarget.setCustomValidity(
                  [...e.currentTarget.value.trim()].length > 80
                    ? "Use até 80 caracteres."
                    : "",
                )
              }
            />
          </label>
          <p>
            O cadastro gera um identificador local. Nenhum script é instalado na
            página.
          </p>
          <div className="row">
            <button disabled={busy} type="button" onClick={() => setKey("")}>
              Cancelar
            </button>
            <button disabled={busy} className="primary">
              Criar instalação
            </button>
          </div>
        </form>
      )}
      {project.installations.length === 0 && (
        <p>Nenhuma instalação vinculada.</p>
      )}
      {project.installations.length > 0 && (
        <p>
          Cobertura pelos últimos recebimentos em UTC. Completa indica registros
          de Runtime e Legacy, sem comprovar disponibilidade atual.
        </p>
      )}
      {project.installations.map((i) => (
        <article key={i.id}>
          <strong>{i.name || "Instalação sem nome"}</strong>
          <code>{i.id}</code>
          <InstallationCoverage runtimeAt={i.runtimeAt} legacyAt={i.legacyAt} />
          <p>
            Runtime {i.runtime} · Legacy {i.legacy}
          </p>
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                setCheck(null);
                const rows = (await request(path + "/" + i.id)) as Receipt[];
                onVerify(i.id, rows);
                setCheck({ id: i.id, rows });
              })
            }
          >
            Verificar recebimentos
          </button>
          {check?.id === i.id && (
            <div aria-live="polite">
              <h3>Último recebimento por fonte</h3>
              {["runtime", "legacy"].map((source) => {
                const row = check.rows.find((item) => item.source === source);
                return (
                  <p key={source}>
                    {source === "legacy" ? "Legacy" : "Runtime"} ·{" "}
                    {row ? (
                      <>
                        {row.version ? "v" + row.version : "Versão ausente"} ·{" "}
                        {row.receivedAt.replace("T", " ").replace("Z", " UTC")}
                        <br />
                        {row.origin ?? "Origem indisponível"}
                      </>
                    ) : (
                      "Sem registro"
                    )}
                  </p>
                );
              })}
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
