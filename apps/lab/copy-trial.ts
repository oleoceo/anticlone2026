import { trialArrivalLimitMs } from "../../packages/policies/trial-limit.js";
import { randomBytes } from "node:crypto";
import type { FastifyRequest, FastifyReply } from "fastify";
import { ctaPaths, localPreview } from "../../packages/policies/checkout.js";
import { labOrigin } from "../admin/origin-access.js";

type Trial = {
  path: string;
  source: string;
  page: string | null;
  conversion: string | null;
  active: () => boolean;
};
export function copyTrials(urls: string[], clock = () => performance.now()) {
  const pending = new Map<string, Trial & { issuedAt: number }>();
  function issue(trial: Trial) {
    const token = randomBytes(24).toString("hex");
    pending.set(token, { ...trial, issuedAt: clock() });
    setTimeout(() => pending.delete(token), 30000).unref();
    return token;
  }
  function start(trial: Trial) {
    const [original, copy] = urls;
    if (
      !labOrigin(original) ||
      !labOrigin(copy) ||
      original === copy ||
      !["/", "/vendas"].includes(trial.path) ||
      !ctaPaths.some((p) => p === trial.source) ||
      (!trial.page && !trial.conversion) ||
      !trial.active()
    )
      return null;
    for (const key of ["page", "conversion"] as const) {
      const value = trial[key];
      if (
        value &&
        (!localPreview(value, key) || new URL(value).origin !== original)
      )
        return null;
    }
    return copy + trial.path + "?trial=" + issue(trial);
  }
  function serve(req: FastifyRequest, reply: FastifyReply, path: string) {
    reply
      .header("Cache-Control", "no-store")
      .header("Referrer-Policy", "no-referrer")
      .header(
        "Content-Security-Policy",
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      );
    const token = (req.query as { trial?: unknown }).trial;
    const trial = typeof token === "string" ? pending.get(token) : undefined;
    if (
      !trial ||
      typeof token !== "string" ||
      req.method !== "GET" ||
      "http://" + req.headers.host !== urls[1] ||
      trial.path !== path ||
      req.url !== path + "?trial=" + token
    )
      return reply
        .type("text/plain; charset=utf-8")
        .code(410)
        .send("Teste indisponível. Avalie novamente no painel.");
    pending.delete(token);
    if (!trial.active())
      return reply
        .code(410)
        .type("text/plain; charset=utf-8")
        .send("Teste expirado. Avalie novamente no painel.");
    let notice = "";
    if (trial.page) {
      const elapsed = clock() - trial.issuedAt;
      if (Number.isFinite(elapsed) && elapsed >= 0) {
        reply.header(
          "Server-Timing",
          "trial-arrival;dur=" + (Math.floor(elapsed * 1000) / 1000).toFixed(3),
        );
        if (elapsed < trialArrivalLimitMs)
          return reply.redirect(trial.page, 303);
        notice =
          "Prazo de página vencido. Chegada em " + Math.ceil(elapsed) + " ms.";
      } else notice = "Tempo de chegada indisponível.";
      if (!trial.conversion)
        return reply
          .type("text/html; charset=utf-8")
          .send(
            `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ensaio local</title><main><h1>Cópia controlada</h1><p>${notice} A página não foi redirecionada.</p><p>Volte ao painel para repetir o ensaio.</p></main></html>`,
          );
    }
    if (!trial.conversion) return reply.code(410).send();
    if (path === trial.source) return reply.redirect(trial.conversion, 303);
    const link =
      trial.source +
      "?trial=" +
      issue({ ...trial, page: null, path: trial.source });
    return reply
      .type("text/html; charset=utf-8")
      .send(
        `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cópia controlada</title><main><h1>Cópia controlada</h1>${notice ? "<p>" + notice + " A página não foi redirecionada.</p>" : ""}<p>Ensaio local em ${path} · Oferta ${trial.source}</p><p>O clique abre o destino de teste no original. Nenhuma compra será realizada.</p><a rel="noreferrer" href="${link}">Abrir checkout de teste</a></main></html>`,
      );
  }
  return { start, serve };
}
