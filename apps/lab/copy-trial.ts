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
export function copyTrials(urls: string[]) {
  const pending = new Map<string, Trial>();
  function issue(trial: Trial) {
    const token = randomBytes(24).toString("hex");
    pending.set(token, trial);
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
    if (trial.page) return reply.redirect(trial.page, 303);
    if (!trial.conversion) return reply.code(410).send();
    if (path === trial.source) return reply.redirect(trial.conversion, 303);
    const link =
      trial.source + "?trial=" + issue({ ...trial, path: trial.source });
    return reply
      .type("text/html; charset=utf-8")
      .send(
        `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cópia controlada</title><main><h1>Cópia controlada</h1><p>Ensaio local em ${path} · Oferta ${trial.source}</p><p>O clique abre o destino de teste no original. Nenhuma compra será realizada.</p><a rel="noreferrer" href="${link}">Abrir checkout de teste</a></main></html>`,
      );
  }
  return { start, serve };
}
