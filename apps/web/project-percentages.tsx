import { useEffect, useRef, useState } from "react";
import type { ProjectPercentages } from "../admin/project-percentages.js";
import type { Percentages } from "../../packages/analytics/percentages.js";
import { PercentageFields } from "./percentage-fields.js";

export class StalePercentages extends Error {}

type Props = {
  projectId: string;
  archived: boolean;
  csrf: string;
  busy: boolean;
  request: (path: string, options?: RequestInit) => Promise<ProjectPercentages>;
  run: (action: () => Promise<void>) => Promise<void>;
};

export function PercentageEditor({
  projectId,
  archived,
  csrf,
  busy,
  request,
  run,
}: Props) {
  const [saved, setSaved] = useState<ProjectPercentages | null>(null);
  const [draft, setDraft] = useState<Percentages | null>(null);
  const [stale, setStale] = useState(false);
  const [notice, setNotice] = useState("");
  const status = useRef<HTMLParagraphElement>(null);
  const focus = useRef(false);
  useEffect(() => {
    if (!busy && focus.current) {
      focus.current = false;
      status.current?.focus();
    }
  }, [busy, notice]);
  const dirty =
    saved && JSON.stringify(saved.percentages) !== JSON.stringify(draft);
  function update(write: boolean) {
    if (busy || (write && (archived || stale || !saved || !dirty))) return;
    void run(async () => {
      setNotice("");
      try {
        const result = await request(
          "/projects/" + projectId + "/percentages",
          write
            ? {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "X-CSRF-Token": csrf,
                },
                body: JSON.stringify({
                  revision: saved?.revision,
                  percentages: draft,
                }),
              }
            : undefined,
        );
        setStale(false);
        setSaved(result);
        setDraft(result.percentages);
        setNotice(write ? "Percentuais salvos." : "Percentuais carregados.");
      } catch (error) {
        if (error instanceof StalePercentages) {
          setStale(true);
          setNotice(error.message);
          return;
        }
        setNotice(
          write
            ? "Gravação não confirmada. Confira a mensagem e recarregue os percentuais."
            : "Não foi possível carregar os percentuais.",
        );
        throw error;
      } finally {
        focus.current = true;
      }
    });
  }
  return (
    <section className="activity" aria-label="Percentuais de proteção">
      <h2 id="section-percentages" tabIndex={-1}>
        Percentuais de proteção
      </h2>
      <p>Salvar não ativa redirecionamentos.</p>
      <button type="button" disabled={busy} onClick={() => update(false)}>
        {saved ? "Recarregar percentuais" : "Ver percentuais"}
      </button>
      <p ref={status} role="status" tabIndex={-1}>
        {notice}
      </p>
      {draft && (
        <>
          <p>
            Escolha a abrangência por tipo de tráfego. Use 0% para desativar uma
            combinação. Os valores são independentes.
          </p>
          <PercentageFields
            value={draft}
            disabled={archived || stale || busy}
            onChange={(value) => {
              setNotice("");
              setDraft(value);
            }}
          />
          {dirty && (
            <p className="warning">
              Alterações não salvas. Recarregar descarta o rascunho.
            </p>
          )}
          {!archived && (
            <button
              type="button"
              disabled={busy || stale || !dirty}
              onClick={() => update(true)}
            >
              Salvar percentuais
            </button>
          )}
        </>
      )}
    </section>
  );
}
