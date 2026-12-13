import Fastify from "fastify";
import { randomBytes, timingSafeEqual } from "node:crypto";
import rateLimit from "@fastify/rate-limit";
import { createAdminSessions } from "./sessions.js";

// Local, synthetic data only. No shared cookies with the 127.0.0.1 lab.
export async function startAdmin(report: () => Promise<unknown>, port = 0) {
  const app = Fastify({ bodyLimit: 1024 });
  const sessions = createAdminSessions();
  const key = randomBytes(32).toString("base64url");
  const cookie = "__Host-anticlone";
  const attributes = "; Path=/; HttpOnly; Secure; SameSite=Strict";
  const nonces = new WeakMap<object, string>();
  let authority = "";
  await app.register(rateLimit, { global: false });
  app.addHook("onRequest", async (req, reply) => {
    const nonce = randomBytes(24).toString("base64url");
    nonces.set(req, nonce);
    reply
      .header("Cache-Control", "no-store")
      .header(
        "Content-Security-Policy",
        "default-src 'none'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; script-src 'nonce-" +
          nonce +
          "'; style-src 'nonce-" +
          nonce +
          "'",
      );
    if (
      !authority ||
      req.headers.host !== authority ||
      (req.method === "POST" && req.headers.origin !== "http://" + authority)
    )
      return reply.code(403).send();
  });
  const extract = (header?: string) =>
    header
      ?.split(/;\s*/)
      .find((c) => c.startsWith(cookie + "="))
      ?.slice(cookie.length + 1);
  app.post(
    "/session",
    { config: { rateLimit: { max: 8, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const input = (req.body as { key?: unknown } | null)?.key;
      if (
        typeof input !== "string" ||
        Buffer.byteLength(input) !== key.length ||
        !timingSafeEqual(Buffer.from(input), Buffer.from(key))
      )
        return reply.code(401).send();
      const previous = extract(req.headers.cookie);
      if (previous) sessions.revoke(previous);
      const session = sessions.create();
      if (!session) return reply.code(429).send();
      return reply
        .header("Set-Cookie", cookie + "=" + session.id + attributes)
        .code(204)
        .send();
    },
  );
  app.get("/report", async (req, reply) => {
    const session = sessions.get(extract(req.headers.cookie));
    if (!session) return reply.code(401).send();
    return { csrf: session.csrf, data: await report() };
  });
  app.post("/logout", async (req, reply) => {
    const id = extract(req.headers.cookie);
    if (!id || !sessions.verifyCsrf(id, req.headers["x-csrf-token"]))
      return reply.code(403).send();
    sessions.revoke(id);
    return reply
      .header("Set-Cookie", cookie + "=; Max-Age=0" + attributes)
      .code(204)
      .send();
  });
  app.get("/", async (req, reply) =>
    reply.type("text/html")
      .send(`<!doctype html><html lang="pt-BR"><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>AntiClone • Acesso local</title>
 <style nonce="${nonces.get(req)}">body{font:17px/1.55 system-ui;background:#10192b;color:#edf4ff;margin:9vh auto;width:min(88%,640px)}small,button{color:#66f1cc}button,input{font:inherit;background:#1a2940;border:1px solid #68829b;border-radius:8px;padding:10px;margin:8px 0}input{color:white;width:90%}button{cursor:pointer}article{background:#1a2940;padding:16px;border-radius:12px;margin:12px 0}</style>
 <small>ANTICLONE / LABORATÓRIO PRIVADO</small><h1>Diagnóstico da cópia</h1>
 <form hidden><label>Chave local<br><input type=password required autocomplete=off></label><br><button>Entrar</button></form>
 <p role=status></p><main></main><button id=logout hidden>Sair</button>
 <script nonce="${nonces.get(req)}">
 const form=document.querySelector('form'),input=document.querySelector('input'),msg=document.querySelector('p'),view=document.querySelector('main'),out=document.querySelector('#logout')
 let token=''
 async function refresh(){
   const response=await fetch('/report')
   form.hidden=response.ok;out.hidden=!response.ok;view.replaceChildren();token=''
   if(response.status===401)return
   if(!response.ok)throw Error()
   const {csrf,data}=await response.json();token=csrf
   msg.textContent=data.incidents.length+' incidentes exibidos · dados sintéticos'
   for(const text of [...data.sources.map(s=>s.source+' · v'+s.version+' · '+s.total+' registros'),...data.incidents.map(i=>i.id+' · '+i.delivery)]){
    const row=document.createElement('article');row.textContent=text;view.append(row)
   }
 }
 function failed(){msg.textContent='Serviço indisponível'}
 form.onsubmit=async e=>{
  e.preventDefault()
  try{
   const response=await fetch('/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:input.value})})
   input.value=''
   if(!response.ok){msg.textContent=response.status===429?'Aguarde antes de tentar novamente':'Chave recusada';return}
   await refresh()
  }catch{failed()}
 }
 out.onclick=async()=>{try{
   const response=await fetch('/logout',{method:'POST',headers:{'X-CSRF-Token':token}})
   if(!response.ok)throw Error()
   msg.textContent='';await refresh()
 }catch{failed()}}
 refresh().catch(failed)
 </script></html>`),
  );
  const address = await app.listen({ host: "127.0.0.1", port });
  authority = "localhost:" + new URL(address).port;
  return { app, key, url: "http://" + authority };
}
