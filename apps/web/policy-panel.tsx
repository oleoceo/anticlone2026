import { useEffect, useRef, useState } from "react";
import type { Outcome } from "../admin/policy-diagnostic.js";
import { ctaPaths } from "../../packages/policies/checkout.js";
import { PolicyOutcome } from "./policy-outcome.js";

type Props = {
  projectId: string;
  csrf: string;
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
  request: (path: string, options: RequestInit) => Promise<Outcome | null>;
};
export function PolicyPanel({ projectId, csrf, busy, request, run }: Props) {
  const [result, setResult] = useState<Outcome | null>(null);
  const [message, setMessage] = useState("");
  const status = useRef<HTMLParagraphElement>(null);
  const pending = useRef(false);
  useEffect(() => {
    if (!busy && pending.current) {
      pending.current = false;
      status.current?.focus();
    }
  }, [busy, message]);
  return (
    <section className="activity" aria-label="Avaliação local de políticas">
      <h2>Avaliação local de políticas</h2>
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
          setResult(null);
          setMessage("");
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
            setResult(null);
            setMessage("Consultando…");
            try {
              const outcome = await request("/lab/policy-evaluation", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "X-CSRF-Token": csrf,
                },
                body,
              });
              setResult(outcome);
              setMessage(
                outcome
                  ? "Avaliação concluída. Reavalie após mudanças nas regras."
                  : "Avaliação indisponível. Confira o código, a rota, as pausas e o incidente ativo.",
              );
            } catch (error) {
              setMessage(
                "Não foi possível avaliar. Confira o código e tente novamente.",
              );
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
      {result && <PolicyOutcome result={result} />}
    </section>
  );
}
