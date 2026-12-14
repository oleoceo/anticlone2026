import { trialArrivalLimitMs } from "../../packages/policies/trial-limit.js";
import { useLayoutEffect, useEffect, useRef, useState } from "react";
import type { Outcome } from "../admin/policy-diagnostic.js";
import { ctaPaths } from "../../packages/policies/checkout.js";
import { PolicyOutcome } from "./policy-outcome.js";

type Evaluation = Outcome & { scenario: string | null };
type Props = {
  version: number;
  projectId: string;
  csrf: string;
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
  request: (path: string, options: RequestInit) => Promise<Evaluation | null>;
};
export function PolicyPanel({
  version,
  projectId,
  csrf,
  busy,
  request,
  run,
}: Props) {
  // Only the response expires. The draft stays in this project's form.
  const [evaluation, setEvaluation] = useState<{
    version: number;
    result: Evaluation | null;
    message: string;
  } | null>(null);
  const stale = evaluation !== null && evaluation.version !== version;
  const result = stale ? null : evaluation?.result;
  const message = stale
    ? "Avaliação desatualizada. Seus campos foram preservados. Avalie novamente."
    : evaluation?.message;
  const status = useRef<HTMLParagraphElement>(null);
  const pending = useRef(false);
  const resultFocused = useRef(false);
  const activeVersion = useRef<number | null>(version);
  useLayoutEffect(() => {
    activeVersion.current = version;
    return () => {
      activeVersion.current = null;
    };
  }, [version]);
  useEffect(() => {
    if (busy) return;
    if (pending.current || (stale && resultFocused.current)) {
      pending.current = false;
      resultFocused.current = false;
      if (document.activeElement === document.body || !stale)
        status.current?.focus();
    }
  }, [busy, message, stale]);
  return (
    <section
      className="activity"
      aria-label="Avaliação local de políticas"
      onFocusCapture={(event) => {
        resultFocused.current = event.target instanceof HTMLAnchorElement;
      }}
      onBlurCapture={(event) => {
        if (event.relatedTarget) resultFocused.current = false;
      }}
    >
      <h2 id="section-evaluation" tabIndex={-1}>
        Avaliação local de políticas
      </h2>
      <p>
        Abra a página original e depois a cópia controlada. Na cópia, escolha
        “Mostrar código da sessão”. Cole o código aqui para consultar o
        incidente ativo.
      </p>
      <p>
        Tráfego e prazo são condições de teste. A consulta usa as regras salvas
        e não executa redirecionamentos.
      </p>
      <form
        onChange={() => {
          setEvaluation(null);
        }}
        onSubmit={(event) => {
          event.preventDefault();
          if (busy) return;
          const form = event.currentTarget;
          const data = new FormData(form);
          const body = JSON.stringify({
            projectId,
            path: data.get("path"),
            source: data.get("source"),
            traffic: data.get("traffic"),
            sessionId: String(data.get("sessionId")).trim(),
            withinPageDeadline: data.get("deadline") === "within",
          });
          void run(async () => {
            setEvaluation({ version, result: null, message: "Consultando…" });
            try {
              const outcome = await request("/lab/policy-evaluation", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "X-CSRF-Token": csrf,
                },
                body,
              });
              if (activeVersion.current !== version) return;
              setEvaluation({
                version,
                result: outcome,
                message: outcome
                  ? "Avaliação concluída. Reavalie após mudanças nas regras."
                  : "Avaliação indisponível. Confira o código, a rota, as pausas e o incidente ativo.",
              });
            } catch (error) {
              if (activeVersion.current !== version) return;
              setEvaluation({
                version,
                result: null,
                message:
                  "Não foi possível avaliar. Confira o código e tente novamente.",
              });
              throw error;
            } finally {
              pending.current = true;
            }
          });
        }}
      >
        <fieldset disabled={busy}>
          <legend>Condições do laboratório</legend>
          <label>
            Código da sessão de teste
            <input
              name="sessionId"
              required
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
            />
          </label>
          <label>
            Rota da cópia
            <select name="path">
              <option>/</option>
              <option>/vendas</option>
            </select>
          </label>
          <label>
            Oferta para avaliação
            <select name="source">
              {ctaPaths.map((path) => (
                <option key={path}>{path}</option>
              ))}
            </select>
          </label>
          <label>
            Tráfego de teste
            <select name="traffic">
              <option value="unavailable">Indisponível</option>
              <option value="unknown">Sem sinais suficientes</option>
              <option value="paid">Pago</option>
              <option value="organic">Orgânico</option>
              <option value="referral">Referência</option>
            </select>
          </label>
          <label>
            Prazo de teste da página
            <select name="deadline">
              <option value="within">Dentro do prazo</option>
              <option value="late">Prazo vencido</option>
            </select>
          </label>
          <button type="submit">Avaliar políticas</button>
        </fieldset>
      </form>
      <p role="status" tabIndex={-1} ref={status}>
        {message}
      </p>
      {!busy && result?.scenario && /^[a-f0-9]{48}$/.test(result.scenario) && (
        <div>
          <h3>Cenário privado</h3>
          <p>
            {result.preview.page
              ? `A página tem prioridade se a cópia receber o pedido em menos de ${trialArrivalLimitMs} ms após a emissão do passe. Depois desse limite, somente um CTA selecionado poderá abrir o checkout.`
              : "A cópia mostrará a oferta de teste. Clique no CTA dentro do prazo para abrir o checkout selecionado."}
          </p>
          <p>
            Usa as regras desta avaliação uma única vez em até 30 segundos.
            Reavalie após alterações.
          </p>
          <a
            style={{ color: "var(--accent)" }}
            onClick={() => {
              pending.current = true;
              setEvaluation({
                version,
                result: { ...result, scenario: null },
                message: "Cenário solicitado. Reavalie para repetir.",
              });
            }}
            href={"/lab/scenario/" + result.scenario}
            target="_blank"
            rel="noopener noreferrer"
          >
            Executar cenário em nova aba
          </a>
        </div>
      )}
      {result && <PolicyOutcome result={result} />}
    </section>
  );
}
