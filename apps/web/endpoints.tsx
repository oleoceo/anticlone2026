import { useState } from "react";
import type { inspectEndpoints } from "../lab/endpoints.js";
type Result = Awaited<ReturnType<typeof inspectEndpoints>>;
type Props = {
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
  inspect: () => Promise<Result>;
};

export function EndpointPanel({ busy, run, inspect }: Props) {
  const [data, setData] = useState<Result | null>(null);
  return (
    <section aria-label="Endpoints locais" className="endpoints">
      <div className="row">
        <h2>Endpoints locais</h2>
        <button
          disabled={busy}
          onClick={() =>
            run(async () => {
              setData(null);
              setData(await inspect());
            })
          }
        >
          Verificar endpoints
        </button>
      </div>
      <p>
        Compara os quatro arquivos atuais entre si e confere as versões atual e
        anterior nas duas origens com o manifesto do build.
      </p>
      <div aria-live="polite">
        {data?.components.map((c) => (
          <div className="component" key={c.component}>
            <h3>
              {c.component === "bootstrap" ? "Bootstrap" : "Legacy"} · v
              {data.version}
            </h3>
            <strong className={c.verified ? "match" : "warning"}>
              {!c.available
                ? "Verificação incompleta"
                : c.equal
                  ? "Quatro arquivos idênticos"
                  : "Conteúdo divergente"}
            </strong>
            <p className={c.verified ? "match" : "warning"}>
              {c.verified
                ? "Seis arquivos conferidos com o build"
                : "Integridade não confirmada. Abra os detalhes."}
            </p>
            {c.routes.map((pair, index) => (
              <details key={pair.origin}>
                <summary>
                  {index === 0 ? "Original" : "Cópia"} · {pair.origin} ·{" "}
                  {pair.equal
                    ? "Alias igual à versão atual"
                    : pair.alias.available && pair.versioned.available
                      ? "Alias diferente da versão atual"
                      : "Indisponível"}
                  {[pair.alias, pair.versioned, pair.previous].some(
                    (file) => file.integrity.status !== "verified",
                  ) && (
                    <strong className="warning"> · Conferir integridade</strong>
                  )}
                </summary>
                {[pair.alias, pair.versioned, pair.previous].map((item, i) => (
                  <div key={item.url}>
                    <small>
                      {i === 0
                        ? "Alias"
                        : i === 1
                          ? "Versão atual"
                          : "Versão anterior"}{" "}
                      · {item.available ? "Disponível" : "Indisponível"}
                    </small>
                    <code>{item.url}</code>
                    <p>
                      {
                        {
                          verified: "Íntegro",
                          unavailable: "Arquivo indisponível",
                          unverified: "Sem referência válida",
                          mismatch: "Divergente do build",
                        }[item.integrity.status]
                      }
                    </p>
                    {item.integrity.expected &&
                      item.integrity.status !== "verified" && (
                        <code>Esperado · {item.integrity.expected}</code>
                      )}
                    {item.sha256 && <code>SHA-256 · {item.sha256}</code>}
                  </div>
                ))}
              </details>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
