import { execFileSync } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, request } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
const host = "127.0.0.1";

async function certificate(name: string) {
  const dir = await mkdtemp(join(tmpdir(), "https-loopback-"));
  try {
    await writeFile(
      join(dir, "fixture.cnf"),
      "[req]\ndistinguished_name = dn\n[dn]\nCN = Common Name\n",
    );
    execFileSync(
      "openssl",
      [
        "req",
        "-config",
        "fixture.cnf",
        "-x509",
        "-newkey",
        "ec",
        "-pkeyopt",
        "ec_paramgen_curve:prime256v1",
        "-nodes",
        "-days",
        "1",
        "-subj",
        "/CN=" + name,
        "-addext",
        "subjectAltName=DNS:" + name,
        "-addext",
        "basicConstraints=critical,CA:TRUE",
        "-keyout",
        "key.pem",
        "-out",
        "cert.pem",
      ],
      { cwd: dir, stdio: "ignore", timeout: 5000 },
    );
    return {
      key: await readFile(join(dir, "key.pem")),
      cert: await readFile(join(dir, "cert.pem")),
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function startHttpsFixture(
  name: string,
  cleanup: Array<() => Promise<unknown>>,
  handle: (
    req: IncomingMessage,
    res: ServerResponse,
    authority: string,
  ) => Promise<void>,
) {
  const tls = await certificate(name);
  let authority = "";
  const proxy = createServer(tls, (req, res) => {
    if (req.headers.host !== authority) {
      res.writeHead(403).end();
      return;
    }
    void handle(req, res, authority).catch(() => res.writeHead(502).end());
  });
  async function stop() {
    if (!proxy.listening) return;
    const closed = once(proxy, "close");
    proxy.close();
    proxy.closeAllConnections();
    await closed;
  }
  cleanup.unshift(stop);
  proxy.listen(0, host);
  await once(proxy, "listening");
  const { port } = proxy.address() as AddressInfo;
  authority = name + ":" + port;

  function probe(
    path: string,
    options: {
      method?: string;
      json?: object;
      servername?: string;
      ca?: Buffer | null;
      authority?: string;
      origin?: string | null;
    } = {},
  ) {
    return new Promise<{ status: number | undefined; body: string }>(
      (resolve, reject) => {
        const req = request(
          {
            host,
            port,
            path,
            agent: false,
            method: options.method ?? "GET",
            servername: options.servername ?? name,
            ca: options.ca === null ? undefined : (options.ca ?? tls.cert),
            rejectUnauthorized: true,
            signal: AbortSignal.timeout(3000),
            headers: {
              ...(options.json ? { "content-type": "application/json" } : {}),
              host: options.authority ?? authority,
              ...(options.origin === null
                ? {}
                : { origin: options.origin ?? "https://" + authority }),
            },
          },
          (res) => {
            let body = "";
            res.setEncoding("utf8");
            res.on("data", (chunk) => {
              body += chunk;
            });
            res.once("error", reject);
            res.once("end", () => resolve({ status: res.statusCode, body }));
          },
        );
        req.once("error", reject);
        req.end(options.json ? JSON.stringify(options.json) : undefined);
      },
    );
  }
  return { name, authority, cert: tls.cert, probe, stop };
}
