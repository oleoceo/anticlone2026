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
        Compara o conteúdo do alias e da rota versionada na página original e na
        cópia.
      </p>
      <div aria-live="polite">
        {data?.components.map((c) => (
          <div className="component" key={c.component}>
            <h3>
              {c.component === "bootstrap" ? "Bootstrap" : "Legacy"} · v
              {data.version}
            </h3>
            <strong className={c.equal ? "match" : "warning"}>
              {!c.available
                ? "Verificação incompleta"
                : c.equal
                  ? "Quatro arquivos idênticos"
                  : "Conteúdo divergente"}
            </strong>
            {c.routes.map((pair, index) => (
              <details key={pair.origin}>
                <summary>
                  {index === 0 ? "Original" : "Cópia"} · {pair.origin} ·{" "}
                  {pair.equal
                    ? "Par idêntico"
                    : pair.alias.available && pair.versioned.available
                      ? "Par divergente"
                      : "Indisponível"}
                </summary>
                {[pair.alias, pair.versioned].map((item, i) => (
                  <div key={item.url}>
                    <small>
                      {i === 0 ? "Alias" : "Rota versionada"} ·{" "}
                      {item.available ? "Disponível" : "Indisponível"}
                    </small>
                    <code>{item.url}</code>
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
