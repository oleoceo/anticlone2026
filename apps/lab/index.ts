import { visitPath } from "../../packages/lab/visit-module.js";
import {
  isPageDestination,
  isCtaDestination,
} from "../../packages/policies/checkout.js";
import { registerOrdinary } from "./ordinary.js";
import type { OrdinarySignals } from "./ordinary-policy.js";
import { registerVisit, visitPanel } from "./visit.js";
import { paintPanel } from "./paint.js";
import { copyTrials } from "./copy-trial.js";
import { sessionCode } from "./session-code.js";
import { createPolicyReader } from "./policy-evaluation.js";
import { liveCheckoutPanel } from "./cta-live.js";
import { countCheckoutLinks } from "./cta-links.js";
import { createKitReader, modulePath } from "./kit.js";
import { recordReceipt, reconcileReceipts } from "../worker/attempts.js";
import { createServer } from "node:http";
import { labOrigin } from "../admin/origin-access.js";
import { recordServedPage } from "./discovery.js";
import { localReceipt, sendLocal } from "./smtp.js";
import { version } from "./endpoints.js";
import { diagnostic, diagnosticPanel } from "./diagnostic.js";
import Fastify, { type FastifyInstance } from "fastify";
import { EVENTS_PATH, eventEndpoint } from "../../packages/contracts/events.js";
import { readFile } from "node:fs/promises";
import { SMTPServer } from "smtp-server";
import type { AddressInfo, Socket } from "node:net";
import type { Pool } from "pg";
import { createApp } from "../public/app.js";
import { processOne, deliverOne } from "../worker/index.js";

const host = "127.0.0.1";
export async function lab(
  db: Pool,
  fixed = false,
  ordinarySignals: OrdinarySignals = [],
) {
  await reconcileReceipts(db);
  const originalSite = Fastify({ forceCloseConnections: true }),
    copySite = Fastify({ forceCloseConnections: true });
  const project = crypto.randomUUID(),
    id = crypto.randomUUID();
  const messages: string[] = [];
  const probes = new Map<string, string | null>();
  const smtp = new SMTPServer({
    closeTimeout: 500,
    disabledCommands: ["AUTH", "STARTTLS"],
    disableReverseLookup: true,
    onData(stream, _, done) {
      let raw = "";
      stream.on("data", (chunk) => (raw += chunk));
      stream.on("end", () => {
        const receipt = localReceipt(raw);
        if (!receipt || (receipt.test && !probes.has(receipt.id)))
          return done(new Error("Unknown local message"));
        if (receipt.test) probes.set(receipt.id, new Date().toISOString());
        else {
          void recordReceipt(db, id, receipt.id).then(
            (ok) => {
              if (!ok) return done(new Error("Unknown attempt"));
              messages.push(raw);
              done();
            },
            () => done(new Error("Receipt unavailable")),
          );
          return;
        }
        done();
      });
    },
  });
  const urls: string[] = [];
  const trials = copyTrials(urls);
  registerVisit(copySite, db, urls, () => ({
    project,
    id,
    startTrial: trials.start,
    evaluate: createPolicyReader(db, {
      projectId: project,
      installationId: id,
      original: urls[0],
      copy: urls[1],
    }),
  }));
  const ordinary = await registerOrdinary(
    db,
    originalSite,
    copySite,
    urls,
    project,
    id,
    ordinarySignals,
  );
  copySite.addHook("onRequest", async (req, reply) => {
    if (Object.hasOwn(req.query as object, "trial"))
      return trials.serve(req, reply, req.url.split("?")[0]);
  });
  const served = new Set<string>();
  let endpoint = "";
  let alternateEndpoint = "";
  async function loadRoutes() {
    const {
      rows: [row],
    } = await db.query<{
      original_origin: string;
      bootstrap: string;
      legacy: string;
      runtime_endpoint: string;
      legacy_endpoint: string;
    }>(
      `SELECT p.original_origin,i.bootstrap_route AS bootstrap,i.legacy_route AS legacy,i.runtime_endpoint,i.legacy_endpoint
    FROM public.installations i JOIN public.projects p ON p.id=i.project_id WHERE i.project_id=$1 AND i.id=$2`,
      [project, id],
    );
    return row && labOrigin(row.original_origin) ? row : null;
  }
  type Routes = Awaited<ReturnType<typeof loadRoutes>>;
  let lastRoutes: Routes = null;
  let pending: Promise<Routes> | undefined;
  function readRoutes() {
    if (pending) return pending;
    let timer: ReturnType<typeof setTimeout>;
    const timeout = new Promise<Routes>((resolve) => {
      timer = setTimeout(() => resolve(lastRoutes), 500);
    });
    pending = Promise.race([loadRoutes(), timeout])
      .then((value) => (lastRoutes = value ?? lastRoutes))
      .catch(() => lastRoutes)
      .finally(() => {
        clearTimeout(timer);
        pending = undefined;
      });
    return pending;
  }
  async function registerAssets(
    site: FastifyInstance,
    origins: () => readonly string[],
  ) {
    for (const part of ["bootstrap", "legacy"] as const) {
      for (const release of ["alias", "1.0.0", "1.1.0"]) {
        const bytes = await readFile(
          `dist/browser/${part}/v${release === "alias" ? version : release}.js`,
        );
        for (const target of ["default", "alternate"]) {
          const path = await visitPath(id, part, release, target);
          const bundle = await visitPath(id, part, release, target, true);
          site.get(bundle, async (req, reply) => {
            if (
              !origins().includes("http://" + req.headers.host) ||
              req.url !== bundle
            )
              return reply.code(404).send();
            return reply
              .header("Cache-Control", "no-store")
              .header("Cross-Origin-Resource-Policy", "cross-origin")
              .type("text/javascript")
              .send(bytes);
          });
          site.get(path, async (req, reply) => {
            if (
              !origins().includes("http://" + req.headers.host) ||
              req.url !== path ||
              !endpoint ||
              !alternateEndpoint
            )
              return reply.code(404).send();
            const args = JSON.stringify([
              id,
              eventEndpoint(
                target === "default" ? endpoint : alternateEndpoint,
                release,
              ),
              urls,
              true,
            ]);
            return reply
              .header("Cache-Control", "no-store")
              .header("Cross-Origin-Resource-Policy", "cross-origin")
              .type("text/javascript")
              .send(
                `import('${new URL(bundle, "http://" + req.headers.host).href}').then(({${part}})=>${part}(...${args}));`,
              );
          });
        }
      }
    }
  }
  for (const [i, site] of [originalSite, copySite].entries()) {
    await registerAssets(site, () => [urls[i]]);
    for (const part of ["bootstrap", "legacy"]) {
      for (const release of new Set(["1.0.0", "1.1.0", version])) {
        const bytes = await readFile(
          "dist/browser/" + part + "/v" + release + ".js",
        );
        const paths = ["/assets/" + part + "/v" + release + ".js"];
        if (release === version) paths.push("/" + part + ".js");
        for (const path of paths)
          site.get(path, async (_, reply) =>
            reply.type("text/javascript").send(bytes),
          );
      }
    }
    if (i === 0) {
      for (const kind of ["pagina", "oferta"]) {
        site.get("/" + kind + "/:slug", async (req, reply) => {
          const path =
            kind === "pagina" ? req.url.replace(/\?mode=manual$/, "") : req.url;
          if (
            "http://" + req.headers.host !== urls[0] ||
            !(kind === "pagina"
              ? isPageDestination(path)
              : isCtaDestination(path))
          )
            return reply.code(404).send();
          return reply
            .type("text/plain; charset=utf-8")
            .send(
              (kind === "pagina" ? "Página" : "Oferta") + " de teste · " + path,
            );
        });
      }

      const links = new WeakMap<object, number[]>();
      site.addHook("onSend", async (req, reply, payload) => {
        if (
          req.method === "GET" &&
          reply.statusCode === 200 &&
          typeof payload === "string" &&
          (req.routeOptions.url === "/" ||
            req.routeOptions.url === "/vendas") &&
          "http://" + req.headers.host === urls[0]
        ) {
          try {
            const counts = countCheckoutLinks(payload);
            if (counts) links.set(req, counts);
          } catch {
            console.warn("Leitura de links indisponível");
          }
        }
        return payload;
      });
      site.addHook("onResponse", async (req, reply) => {
        const path = req.routeOptions.url;
        if (
          req.method !== "GET" ||
          reply.statusCode !== 200 ||
          (path !== "/" && path !== "/vendas") ||
          "http://" + req.headers.host !== urls[0]
        )
          return;
        try {
          await recordServedPage(
            db,
            id,
            urls[0],
            path,
            new Date(),
            links.get(req),
          );
        } catch {
          console.warn("Falha ao registrar página do laboratório");
        }
      });
    }
    site.get(
      "/checkout/basico",
      async () => "Checkout de teste · Plano Básico",
    );
    site.get(
      "/checkout/premium",
      async () => "Checkout de teste · Plano Premium",
    );
    site.get("/checkout", async () => "Checkout de teste");
    for (const path of ["/", "/vendas"] as const)
      site.get(path, async (req, reply) => {
        if (!endpoint) return reply.code(503).send();
        let preparation: Promise<string> | undefined;
        if (
          i === 1 &&
          req.method === "GET" &&
          req.url === path &&
          "http://" + req.headers.host === urls[1]
        ) {
          reply.header("Cache-Control", "no-store");
          preparation = ordinary(path, performance.now()).catch(() => "");
        }
        served.add(urls[i]);
        served.add(urls[i] + path);
        const mode = (req.query as { mode?: string }).mode;
        const parts =
          mode === "manual"
            ? []
            : mode === "legacy"
              ? ["legacy"]
              : mode === "runtime"
                ? ["bootstrap"]
                : mode === "reverse"
                  ? ["legacy", "bootstrap"]
                  : ["bootstrap", "legacy"];
        const routes = parts.length ? await readRoutes() : null;
        function asset(component: string) {
          const value =
            component === "legacy" ? routes?.legacy : routes?.bootstrap;
          return modulePath(component, value);
        }
        const config = (part: string) =>
          JSON.stringify([
            id,
            eventEndpoint(
              routes?.[
                part === "legacy" ? "legacy_endpoint" : "runtime_endpoint"
              ] === "alternate"
                ? alternateEndpoint
                : endpoint,
              part === "legacy" ? routes?.legacy : routes?.bootstrap,
            ),
            urls,
            true,
          ]);
        const common = (await preparation) ?? "";
        return reply.type("text/html")
          .send(`<!doctype html><html lang="pt-BR"><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>AntiClone • Laboratório</title>
   <style>body{margin:10vh auto;width:min(86%,680px);font:18px/1.6 system-ui;background:#10192b;color:#edf4ff}small,a{color:#6ee7c3}h1{line-height:1.1}section{padding:24px;background:#1a2940;border-radius:18px}strong{font-size:28px}nav{display:flex;gap:24px;flex-wrap:wrap}</style>
   <small>ANTICLONE / LABORATÓRIO LOCAL</small><h1>${i ? "Cópia controlada" : "Página original"}</h1>
   <p>Dados sintéticos. O envio de e-mail fica restrito à caixa local.</p>
   <section><small>TOTAIS DAS DUAS PÁGINAS</small><p id="stats">Consultando o banco…</p><a href="/checkout">Checkout de teste →</a></section>
   <nav aria-label="Planos de teste"><a href="/checkout/basico">Plano Básico</a><a href="/checkout/premium">Plano Premium</a></nav>
   <p>Rota sintética · ${path}</p><nav><a href="/vendas">Página de vendas</a><a href="${urls[1 - i]}">Abrir ${i ? "original" : "cópia"}</a><a href="/?mode=legacy">Só Legacy</a><a href="/?mode=runtime">Só Runtime</a></nav>
   ${i === 0 ? liveCheckoutPanel(urls[0]) : sessionCode(urls[1], id)}
   ${i === 1 ? visitPanel(urls[1], id, path) : ""}${common}
   ${paintPanel}
   ${diagnosticPanel}
   <script>async function refresh(){try{const s=await (await fetch('/stats')).json();document.querySelector('#stats').textContent='Runtime '+s.runtime+' · Legacy '+s.legacy+' · Incidentes '+s.incidents+' · E-mails locais '+s.emails}catch{document.querySelector('#stats').textContent='Dados indisponíveis'}}refresh();setInterval(refresh,2000)</script>
   ${parts.map((p) => `<script type=module>import {${p}} from '${asset(p)}';const args=${config(p)};${p}(...args);${p}(...args)</script>`).join("")}`);
      });
    site.get("/diagnostic", async () => diagnostic(db, id, urls[i]));
    site.get("/stats", async () => ({
      ...(
        await db.query(
          `SELECT count(*) FILTER(WHERE source='runtime')::int runtime,count(*) FILTER(WHERE source='legacy')::int legacy,(SELECT count(*)::int FROM incidents WHERE project_id=$2) incidents FROM observations WHERE installation_id=$1`,
          [id, project],
        )
      ).rows[0],
      emails: messages.length,
    }));
    urls.push(await site.listen({ host, port: fixed ? 4330 + i : 0 }));
  }
  await db.query(
    "INSERT INTO projects (id,original_origin,name) VALUES ($1,$2,'Laboratório AntiClone')",
    [project, urls[0]],
  );
  await db.query("INSERT INTO installations VALUES ($1,$2)", [id, project]);
  const api = await createApp(
    db,
    urls,
    (event, origin) =>
      event.installationId === id &&
      event.context === "http" &&
      !!origin &&
      origin === event.origin &&
      served.has(origin + (event.pagePath ?? "")),
    id,
    (app) =>
      registerAssets(app, () =>
        [endpoint, alternateEndpoint]
          .filter(Boolean)
          .map((url) => new URL(url).origin),
      ),
  );
  await api.ready();
  const secondary = createServer(api.routing);
  await new Promise<void>((resolve, reject) => {
    secondary.once("error", reject);
    secondary.listen(0, host, resolve);
  });
  alternateEndpoint =
    "http://" +
    host +
    ":" +
    (secondary.address() as AddressInfo).port +
    EVENTS_PATH;
  endpoint = (await api.listen({ host, port: fixed ? 4310 : 0 })) + EVENTS_PATH;
  await new Promise<void>((resolve, reject) => {
    smtp.once("error", reject);
    smtp.listen(0, host, resolve);
  });
  const smtpClients = new Set<Socket>();
  smtp.server.on("connection", (socket: Socket) => {
    smtpClients.add(socket);
    socket.once("close", () => smtpClients.delete(socket));
  });
  const port = (smtp.server.address() as AddressInfo).port;
  async function drain() {
    while (await processOne(db, id, urls[1])) {
      /* drain local queue */
    }
    // The isolated SMTP sink can confirm receipt even if the sender lost the acknowledgement.
    try {
      return await deliverOne(db, id, port);
    } finally {
      await reconcileReceipts(db);
    }
  }
  return {
    urls,
    startTrial: trials.start,
    smtpPort: port,
    id,
    project,
    endpoint,
    alternateEndpoint,
    evaluate: createPolicyReader(db, {
      projectId: project,
      installationId: id,
      original: urls[0],
      copy: urls[1],
    }),
    kit: createKitReader(db, project, id, urls, endpoint, alternateEndpoint),
    messages,
    async testNotification() {
      const token = crypto.randomUUID();
      probes.set(token, null);
      try {
        await sendLocal(port, {
          messageId: `<probe-${token}@example.test>`,
          subject: "AntiClone • Teste local",
          text: "Teste de entrega do laboratório AntiClone.",
        });
        const receivedAt = probes.get(token);
        if (!receivedAt) throw Error("Missing SMTP receipt");
        return { receivedAt };
      } finally {
        probes.delete(token);
      }
    },
    drain,
    close: async () => {
      const results = await Promise.allSettled([
        new Promise<void>((resolve) => {
          secondary.close(() => resolve());
          secondary.closeAllConnections();
        }),
        api.close(),
        originalSite.close(),
        copySite.close(),
        new Promise<void>((resolve) => {
          smtp.server.once("close", resolve);
          smtp.close(() => {
            for (const socket of smtpClients) socket.destroy();
          });
        }),
      ]);
      const failures = results.filter((r) => r.status === "rejected");
      if (failures.length)
        throw new AggregateError(failures.map((r) => r.reason));
    },
  };
}
