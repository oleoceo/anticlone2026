import { labOrigin, validId } from "../admin/origin-access.js";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import {
  diagnosePolicy,
  type LabEvaluator,
} from "../admin/policy-diagnostic.js";
import { ctaPaths, localPreview } from "../../packages/policies/checkout.js";
import { trialArrivalLimitMs } from "../../packages/policies/trial-limit.js";

export function visitPanel(origin: string, id: string, path: string) {
  if (!labOrigin(origin) || !validId(id) || !["/", "/vendas"].includes(path))
    return "";
  return `<section id="visit-test" hidden aria-label="Visita de teste">
<h2>Visita de teste</h2>
<p>Nesta cópia, as políticas podem agir em visitas com sessão já confirmada. Escolha o tráfego e teste uma ação em nova aba. “Testar página” abre o destino da página. “Testar CTA” abre o checkout da oferta escolhida. Não há compra real.</p>
<form method="post" action="/visit-test" target="_blank" rel="noopener">
<label>Tráfego sintético <select name="traffic"><option value="unknown">Sem sinais suficientes</option><option value="paid">Pago</option><option value="organic">Orgânico</option><option value="referral">Referência</option></select></label>
<label>Oferta sintética <select name="source">${ctaPaths.map((p) => "<option>" + p + "</option>").join("")}</select></label>
<button name="action" value="page">Testar página</button>
<button name="action" value="conversion">Testar CTA</button>
<p role="status"></p></form></section>
<style>#visit-test :is(button,select){display:block;font:inherit;max-width:100%;min-height:46px;margin:8px 0 16px}#visit-test :focus-visible{outline:3px solid #ffca75;outline-offset:3px}</style>
<script>(() => {
if(location.origin!==${JSON.stringify(origin)})return;
const panel=document.getElementById("visit-test"),form=panel.querySelector("form");
panel.hidden=false;
let session;
form.onsubmit=e=>{
  panel.querySelector('[role=status]').textContent="";
  session=null;
  try{
    const data=JSON.parse(localStorage.getItem(${JSON.stringify("anticlone.session.v1." + id)}));
    const age=Date.now()-data.lastActivity;
    if(typeof data.id==="string" && /^[a-f0-9-]{36}$/i.test(data.id) && Number.isSafeInteger(data.lastActivity) && age>=0 && age<86400000)session=data.id;
  }catch{}
  if(!session){e.preventDefault();panel.querySelector('[role=status]').textContent="Sessão indisponível. Recarregue a cópia.";}
};
form.onformdata=e=>{if(!session)return;e.formData.set("path",${JSON.stringify(path)});e.formData.set("sessionId",session);session=null};
})();</script>`;
}

export function registerVisit(
  site: FastifyInstance,
  db: Pool,
  urls: string[],
  getLab: () => LabEvaluator,
) {
  const recent: number[] = [];
  site.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string" },
    (_req, body, done) => done(null, body),
  );
  site.post("/visit-test", { bodyLimit: 512 }, async (req, reply) => {
    const started = performance.now();
    reply
      .header("Cache-Control", "no-store")
      .header("Referrer-Policy", "no-referrer")
      .header(
        "Content-Security-Policy",
        "default-src 'none'; frame-ancestors 'none'",
      );
    if (
      !labOrigin(urls[0]) ||
      !labOrigin(urls[1]) ||
      urls[0] === urls[1] ||
      req.headers.origin !== urls[1] ||
      "http://" + req.headers.host !== urls[1]
    )
      return reply.code(403).send();
    if (req.url !== "/visit-test" || typeof req.body !== "string")
      return reply.code(400).send();
    const params = new URLSearchParams(req.body);
    const { action, path, sessionId, source, traffic } =
      Object.fromEntries(params);
    if (
      params.size !== 5 ||
      (action !== "page" && action !== "conversion") ||
      !sessionId ||
      !path ||
      !source ||
      !traffic
    )
      return reply.code(400).send();
    while (recent.length && recent[0] <= started - 60000) recent.shift();
    if (recent.length >= 12)
      return reply
        .header(
          "Retry-After",
          String(Math.ceil((recent[0] + 60000 - started) / 1000)),
        )
        .code(429)
        .type("text/plain; charset=utf-8")
        .send("Limite de testes atingido. Aguarde um minuto.");
    recent.push(started);
    const lab = getLab();
    const evaluate = () =>
      diagnosePolicy(db, lab, {
        projectId: lab.project,
        path,
        source,
        traffic,
        sessionId,
        withinPageDeadline: true,
      });
    let result = await evaluate();
    // A new visit can arrive before the local worker commits its first incident.
    if (result === null && performance.now() - started < 150) {
      await new Promise((resolve) => setTimeout(resolve, 650));
      result = await evaluate();
    }
    if (result === undefined) return reply.code(400).send();
    const destination = localPreview(result?.preview[action] ?? null, action);
    if (!destination || new URL(destination).origin !== urls[0]) {
      const outcome = result?.[action];
      const blockers = outcome?.blockers ?? [];
      const reason = !outcome
        ? "A sessão ainda não tem uma ocorrência válida nesta página. Aguarde alguns segundos e repita. Se persistir, confira se a página original está cadastrada, ativa e sem pausa."
        : blockers.includes("inactive")
          ? "A política está desativada. No projeto, abra Políticas → Ver políticas, ative a ação e salve."
          : blockers.includes("paused")
            ? "A política está pausada. Retome a ação em Políticas e salve."
            : blockers.includes("invalid_destination")
              ? action === "conversion"
                ? "Oferta sem checkout. Abra Páginas → Ver páginas → Ver CTAs na rota testada e salve um destino para a oferta."
                : "Defina o destino da página em Políticas."
              : blockers.includes("disabled")
                ? "O percentual deste tráfego é 0%. Abra Percentuais → Ver percentuais e ajuste a ação ou escolha outro tráfego."
                : outcome.selection?.reason === "excluded"
                  ? "Esta sessão ficou fora da amostra. Repetir com a mesma sessão mantém o resultado. Confira Percentuais."
                  : "Confira os bloqueios em Avaliar no projeto do laboratório.";
      return reply
        .type("text/html; charset=utf-8")
        .send(
          `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Resultado do teste</title><main><h1>${action === "page" ? "Página" : "CTA"} sem redirecionamento</h1><p>${reason}</p><p>Volte à aba da cópia para tentar novamente.</p></main></html>`,
        );
    }
    if (action === "page" && performance.now() - started >= trialArrivalLimitMs)
      return reply
        .type("text/plain; charset=utf-8")
        .send("Prazo da página vencido.");
    return reply.redirect(destination, 303);
  });
}
