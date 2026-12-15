import { generateKeyPair, privateDecrypt, randomBytes } from "node:crypto";
import { promisify } from "node:util";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import type { ExecutionDecision } from "../../packages/policies/execution.js";
import { trialArrivalLimitMs } from "../../packages/policies/trial-limit.js";
import { redirectProof, receiptLifetimeMs } from "./redirect-proof.js";
import { createLabRecorder } from "./execution-store.js";
import { ordinaryDecisions, type OrdinarySignals } from "./ordinary-policy.js";

type Route = ExecutionDecision["path"];
type Visit = {
  path: Route;
  opened: string;
  expiry: NodeJS.Timeout;
  started: number;
  phase: "new" | "evaluating" | "ready" | "starting";
  actions: Map<string, ExecutionDecision>;
};
const secret = () => randomBytes(24).toString("hex");

// The existing synthetic code stays out of URLs, HTML and request logs.
// Each encryption is bound to one render by the OAEP label.
function clientScript(
  copy: string,
  id: string,
  path: Route,
  ticket: string,
  key: object,
) {
  return `<script>
(async()=>{
  if(location.href!==${JSON.stringify(copy + path)}||top!==self)return;
  try{
    const storage=${JSON.stringify("anticlone.session.v1." + id)}, ticket=${JSON.stringify(ticket)};
    function session(){
      const data=JSON.parse(localStorage.getItem(storage));
      const age=Date.now()-data.lastActivity;
      return Number.isSafeInteger(data.lastActivity)&&age>=0&&age<86400000&&typeof data.id==="string"?data.id:null;
    }
    const issued=performance.now();
    const code=session();
    if(!code)return;
    const key=await crypto.subtle.importKey("jwk",${JSON.stringify(key)},{name:"RSA-OAEP",hash:"SHA-256"},false,["encrypt"]);
    const encode=value=>new TextEncoder().encode(value);
    const sealed=await crypto.subtle.encrypt({name:"RSA-OAEP",label:encode(ticket)},key,encode(code));
    const response=await fetch("/ordinary/prepare",{method:"POST",cache:"no-store",redirect:"error",
      headers:{"Content-Type":"application/json"},body:JSON.stringify({ticket,proof:btoa(String.fromCharCode(...new Uint8Array(sealed)))})});
    if(response.status!==200)return;
    const allowed=await response.json();
    function current(){try{return session()===code&&location.href===${JSON.stringify(copy + path)}}catch{return false}}
    function start(source){
      const form=document.createElement("form");
      form.method="post";form.action="/ordinary/start";
      for(const [name,value] of Object.entries({ticket,source})){
        const input=document.createElement("input");input.type="hidden";input.name=name;input.value=value;form.append(input);
      }
      document.body.append(form);form.submit();form.remove();
    }
    for(const link of document.querySelectorAll('a[href^="/checkout"]')){
      const source=link.getAttribute("href");
      if(!allowed.includes(source))continue;
      link.addEventListener("click",e=>{
        if(!e.isTrusted||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||
          !navigator.userActivation.isActive||performance.now()-issued>=30000||!current()||link.getAttribute("href")!==source)return;
        e.preventDefault();start(source);
      });
    }
    if(allowed.includes("page")&&current()&&performance.now()<${trialArrivalLimitMs}&&document.visibilityState==="visible")start("page");
  }catch{}
})();
</script>`;
}

export async function registerOrdinary(
  db: Pool,
  originalSite: FastifyInstance,
  copySite: FastifyInstance,
  urls: string[],
  projectId: string,
  installationId: string,
  signals: OrdinarySignals,
) {
  const pair = await promisify(generateKeyPair)("rsa", { modulusLength: 2048 });
  const publicKey = pair.publicKey.export({ format: "jwk" });
  const visits = new Map<string, Visit>();
  type Handoff = {
    decision: ExecutionDecision;
    proof: ReturnType<typeof redirectProof>;
  };
  const pending = new Map<string, Handoff>();
  const cookie = "lab_" + secret().slice(0, 16) + "_";
  const timers = new Set<NodeJS.Timeout>();
  let closed = false;
  function later(ms: number, fn: () => void) {
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (!closed) fn();
    }, ms).unref();
    timers.add(timer);
    return timer;
  }
  function forget(ticket: string, visit: Visit) {
    clearTimeout(visit.expiry);
    timers.delete(visit.expiry);
    visits.delete(ticket);
  }
  copySite.addHook("onClose", async () => {
    closed = true;
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    visits.clear();
    for (const entry of pending.values()) entry.proof.abort();
    pending.clear();
  });
  const instance = () => ({
    projectId,
    installationId,
    original: urls[0],
    copy: urls[1],
  });
  const save = (
    d: ExecutionDecision,
    signal: Parameters<ReturnType<typeof createLabRecorder>>[1] = null,
  ) => createLabRecorder(db, instance())(d, signal);
  const remaining = (visit: Visit) =>
    trialArrivalLimitMs - (performance.now() - visit.started);
  function cancel(visit: Visit) {
    const d = visit.actions.get("page");
    if (!d) return;
    visit.actions.delete("page");
    void save(d, "pageDeadline").catch(() => undefined);
  }
  function documentFor(req: FastifyRequest, ticket: string) {
    const visit = visits.get(ticket);
    return visit &&
      req.headers.origin === urls[1] &&
      req.headers.referer === urls[1] + visit.path &&
      "http://" + req.headers.host === urls[1] &&
      req.headers["sec-fetch-site"] === "same-origin" &&
      performance.now() - visit.started < 30000
      ? visit
      : null;
  }
  copySite.post("/ordinary/prepare", { bodyLimit: 768 }, async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const body = req.body as { ticket?: unknown; proof?: unknown };
    if (
      req.url !== "/ordinary/prepare" ||
      !body ||
      typeof body.ticket !== "string" ||
      typeof body.proof !== "string" ||
      Object.keys(body).length !== 2
    )
      return reply.code(400).send();
    const visit = documentFor(req, body.ticket);
    if (!visit || visit.phase !== "new") return reply.code(403).send();
    visit.phase = "evaluating";
    try {
      const sessionId = privateDecrypt(
        {
          key: pair.privateKey,
          oaepHash: "sha256",
          oaepLabel: Buffer.from(body.ticket),
        },
        Buffer.from(body.proof, "base64"),
      ).toString();
      if (
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          sessionId,
        )
      ) {
        forget(body.ticket, visit);
        return reply.code(403).send();
      }
      const decisions = await ordinaryDecisions(
        db,
        instance(),
        visit.path,
        sessionId,
        visit.opened,
        signals,
      );
      for (const decision of decisions) {
        const result = await save(decision);
        if (result.state === "selected")
          visit.actions.set(decision.cta ?? "page", result.decision);
      }
      if (visit.actions.has("page")) {
        if (remaining(visit) <= 0) cancel(visit);
        else later(Math.ceil(remaining(visit)), () => cancel(visit));
      }
      visit.phase = "ready";
      return reply.send([...visit.actions.keys()]);
    } catch {
      forget(body.ticket, visit);
      return reply.code(204).send();
    }
  });

  copySite.post("/ordinary/start", { bodyLimit: 160 }, async (req, reply) => {
    reply
      .header("Cache-Control", "no-store")
      .header("Referrer-Policy", "origin");
    if (
      req.url !== "/ordinary/start" ||
      req.headers["content-type"]?.split(";")[0] !==
        "application/x-www-form-urlencoded" ||
      typeof req.body !== "string"
    )
      return reply.code(400).send();
    const fields = new URLSearchParams(req.body);
    const ticket = fields.get("ticket"),
      source = fields.get("source");
    if (fields.size !== 2 || !ticket || !source) return reply.code(400).send();
    const visit = documentFor(req, ticket);
    const d = visit?.actions.get(source);
    if (
      !visit ||
      visit.phase !== "ready" ||
      !d ||
      req.headers["sec-fetch-mode"] !== "navigate" ||
      req.headers["sec-fetch-dest"] !== "document" ||
      (d.action === "conversion" && req.headers["sec-fetch-user"] !== "?1")
    )
      return reply.code(204).send();
    if (d.action === "page" && remaining(visit) <= 0) {
      cancel(visit);
      return reply.code(204).send();
    }
    // Serialize competing starts. Only a page that did not redirect can
    // leave other selected actions available on the same document.
    visit.phase = "starting";
    visit.actions.delete(source);
    try {
      const attempted = await createLabRecorder(
        db,
        instance(),
        () => remaining(visit) > 0,
      )(d, d.action === "page" ? "navigation" : "click");
      if (attempted.state !== "attempted") return reply.code(204).send();
      if (d.action === "page" && remaining(visit) <= 0) {
        await save(d, "uncertain");
        return reply.code(204).send();
      }
      const receipt = secret();
      const proof = redirectProof(
        reply.raw,
        async () => {
          if (
            reply.raw.statusCode !== 303 ||
            reply.getHeader("location") !== d.original + d.destination
          )
            return false;
          await save(d, "redirect");
          return true;
        },
        (arrived) => {
          pending.delete(receipt);
          if (!arrived && !closed)
            void save(d, "uncertain").catch(() => undefined);
        },
      );
      pending.set(receipt, { decision: d, proof });
      if (reply.raw.destroyed) {
        proof.abort();
        return reply;
      }
      forget(ticket, visit);
      return reply
        .header(
          "Set-Cookie",
          cookie +
            receipt +
            "=1; Path=" +
            d.destination +
            "; HttpOnly; SameSite=Strict; Max-Age=" +
            receiptLifetimeMs / 1000,
        )
        .redirect(d.original + d.destination, 303);
    } catch {
      return reply.code(204).send();
    } finally {
      if (visits.get(ticket) === visit) {
        if (d.action === "page" && visit.actions.size > 0)
          visit.phase = "ready";
        else forget(ticket, visit);
      }
    }
  });

  // Only the controlled destination's completed GET supplies a status.
  originalSite.addHook("onResponse", async (req, reply) => {
    if (
      req.method !== "GET" ||
      "http://" + req.headers.host !== urls[0] ||
      req.headers.referer !== urls[1] + "/" ||
      req.headers["sec-fetch-mode"] !== "navigate" ||
      req.headers["sec-fetch-dest"] !== "document" ||
      req.headers["sec-fetch-site"] !== "same-site" ||
      !reply.raw.writableFinished ||
      (reply.statusCode !== 200 && reply.statusCode !== 503)
    )
      return;
    const matches = (req.headers.cookie ?? "")
      .split(/;\s*/)
      .filter((part) => part.startsWith(cookie) && part.endsWith("=1"))
      .map((part) => part.slice(cookie.length, -2))
      .filter((key) => pending.get(key)?.decision.destination === req.url);
    if (matches.length !== 1) {
      // Two tabs can share matching host cookies. Never assign by order.
      for (const key of matches) pending.get(key)?.proof.abort();
      return;
    }
    const handoff = pending.get(matches[0])!;
    const status = reply.statusCode;
    if (await handoff.proof.claim())
      await save(handoff.decision, status).catch(() => undefined);
  });

  return async (path: Route, started: number) => {
    if (visits.size >= 256 || closed) return "";
    // A espera pelo pool também conta. Sem corte confiável, só monitorar.
    let timeout: NodeJS.Timeout | undefined;
    const opened = await Promise.race([
      db
        .query<{ opened: string }>("SELECT clock_timestamp()::text AS opened")
        .then((result) => result.rows[0].opened),
      new Promise<null>((resolve) => {
        timeout = setTimeout(() => resolve(null), 500).unref();
      }),
    ]).finally(() => clearTimeout(timeout));
    if (!opened) return "";
    if (visits.size >= 256 || closed || performance.now() - started >= 30000)
      return "";
    const ticket = secret();
    const expiry = later(
      Math.max(0, 30000 - (performance.now() - started)),
      () => visits.delete(ticket),
    );
    visits.set(ticket, {
      path,
      started,
      opened,
      expiry,
      phase: "new",
      actions: new Map(),
    });
    return clientScript(urls[1], installationId, path, ticket, publicKey);
  };
}
