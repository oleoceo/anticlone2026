import { X509Certificate } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer } from "node:https";
import type { Duplex } from "node:stream";
import { createSecureContext, TLSSocket } from "node:tls";
import type { FastifyInstance } from "fastify";
import { labOrigin } from "../admin/origin-access.js";
import { browserVersions, loadBrowserAssets } from "../lab/browser-assets.js";
import { parseHttpsDestination } from "../shared/https-destination.js";
import type { LocalScope } from "./session-links.js";

function syntheticHost(host: string) {
  return (
    host.endsWith(".test") &&
    parseHttpsDestination("https://" + host)?.hostname === host
  );
}

function finish(res: ServerResponse, status: number, body?: Buffer) {
  if (status === 413) res.setHeader("Connection", "close");
  res.writeHead(status);
  res.end(body);
}

async function receive(
  app: FastifyInstance,
  req: IncomingMessage,
  res: ServerResponse,
  origin: string,
) {
  if (req.method === "OPTIONS") {
    const headers = req.headers["access-control-request-headers"];
    if (
      req.headers["access-control-request-method"] !== "POST" ||
      (headers !== undefined && headers.toLowerCase() !== "content-type")
    )
      return finish(res, 403);
    res.setHeader("Access-Control-Allow-Methods", "POST");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return finish(res, 204);
  }
  if (req.method !== "POST") return finish(res, 403);
  if (
    req.headersDistinct["content-type"]?.length !== 1 ||
    !/^application\/json(?:;\s*charset=utf-8)?$/i.test(
      req.headers["content-type"] ?? "",
    ) ||
    req.headers["content-encoding"] !== undefined
  )
    return finish(res, 415);
  const chunks: Buffer[] = [];
  let size = 0;
  if (Number(req.headers["content-length"]) > 4096) return finish(res, 413);
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 4096) {
      return finish(res, 413);
    }
    chunks.push(chunk);
  }
  const result = await app.inject({
    method: "POST",
    url: "/events",
    headers: { origin, "content-type": "application/json" },
    payload: Buffer.concat(chunks),
  });
  if (result.statusCode >= 300 && result.statusCode < 400)
    return finish(res, 502);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  finish(res, result.statusCode, result.rawPayload);
}

export async function prepareHttpsOrigin(
  env: NodeJS.ProcessEnv,
  scope: LocalScope,
) {
  const {
    INGESTION_TLS_HOSTS: names,
    INGESTION_TLS_CERT: certPath,
    INGESTION_TLS_KEY: keyPath,
    INGESTION_TLS_PORT: port,
  } = env;
  if ([names, certPath, keyPath, port].every((value) => value === undefined))
    return null;
  const hosts = names?.split(",") ?? [];
  if (
    !certPath ||
    !keyPath ||
    !port ||
    !/^(0|[1-9][0-9]{0,4})$/.test(port) ||
    Number(port) > 65535 ||
    hosts.length !== 2 ||
    hosts[0] === hosts[1] ||
    !hosts.every(syntheticHost) ||
    !labOrigin(scope.original) ||
    !labOrigin(scope.copy) ||
    scope.original === scope.copy
  )
    throw Error("Configuração HTTPS inválida.");
  const origins = new Set([scope.original, scope.copy]);
  const [cert, key] = await Promise.all([
    readFile(certPath),
    readFile(keyPath),
  ]);
  const leaf = new X509Certificate(cert);
  const now = Date.now();
  if (
    !(
      leaf.validFromDate.getTime() <= now && now < leaf.validToDate.getTime()
    ) ||
    !hosts.every((host) =>
      leaf.checkHost(host, { subject: "never", wildcards: false }),
    )
  )
    throw Error("Certificado HTTPS inválido.");
  const context = createSecureContext({ cert, key, minVersion: "TLSv1.2" });
  const asset = await loadBrowserAssets();
  const files = new Map<string, Buffer>();
  for (const part of ["bootstrap", "legacy"] as const)
    for (const version of browserVersions)
      files.set(
        "/assets/" + part + "/v" + version + ".js",
        asset(part, version),
      );

  async function listen(app: FastifyInstance) {
    async function handle(req: IncomingMessage, res: ServerResponse) {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Vary", "Origin");
      const {
        socket,
        headers: { origin },
      } = req;
      if (
        !(socket instanceof TLSSocket) ||
        !socket.servername ||
        !hosts.includes(socket.servername) ||
        req.headersDistinct.host?.length !== 1 ||
        req.headers.host !== socket.servername + ":" + socket.localPort ||
        (origin !== undefined && !origins.has(origin))
      )
        return finish(res, 403);
      if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
      if (req.url === "/events" && origin)
        return receive(app, req, res, origin);
      const file = files.get(req.url ?? "");
      if (req.method !== "GET" || !file) return finish(res, 403);
      res.setHeader("Content-Type", "text/javascript; charset=utf-8");
      finish(res, 200, file);
    }

    const pending = new Set<Promise<void>>();
    const sockets = new Set<Duplex>();
    const server = createServer(
      {
        minVersion: "TLSv1.2",
        SNICallback(name, cb) {
          if (hosts.includes(name)) cb(null, context);
          else cb(Error("SNI inválido."));
        },
      },
      (req, res) => {
        const task = handle(req, res).catch(() => {
          if (!res.headersSent) finish(res, 503);
          else res.destroy();
        });
        pending.add(task);
        void task.finally(() => pending.delete(task));
      },
    );
    server.on("connection", (socket) => {
      sockets.add(socket);
      socket.once("close", () => sockets.delete(socket));
    });
    server.listen(Number(port), "127.0.0.1");
    await once(server, "listening");
    async function stop() {
      const closed = once(server, "close");
      server.close();
      for (const socket of sockets) socket.destroy();
      await closed;
      await Promise.all(pending);
    }
    let closing: Promise<void> | undefined;
    const address = server.address();
    if (!address || typeof address === "string") {
      await stop();
      throw Error("Endereço HTTPS inválido.");
    }
    return { port: address.port, close: () => (closing ??= stop()) };
  }
  return { listen };
}
