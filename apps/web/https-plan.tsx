import { useState } from "react";
import type { HttpsPlan } from "../admin/https-plan.js";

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
  const [changed, setChanged] = useState(false);
  function persist(data?: HttpsPlan) {
    void run(async () => {
      const saved = await request(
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
      );
      setDraft(saved as HttpsPlan);
      setChanged(false);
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
        <button type="button" disabled={busy} onClick={() => persist()}>
          {draft ? "Recarregar cadastro" : "Configurar endereços"}
        </button>
      </div>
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
            {(["first", "second"] as const).map((field, i) => (
              <label key={field}>
                Endereço HTTPS {i + 1}
                <input
                  type="url"
                  required
                  maxLength={512}
                  placeholder="https://"
                  autoComplete="off"
                  value={draft[field]}
                  onChange={(e) => update({ [field]: e.target.value })}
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
              <button className="primary" disabled={!changed}>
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
