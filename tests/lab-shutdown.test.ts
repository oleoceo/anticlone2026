import { on, once } from "node:events";
import { createConnection, type Socket } from "node:net";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";
import { lab } from "../apps/lab/index.js";

test("T4 • painel e laboratório encerram em até 2 s com HTTP ocioso e SMTP sem QUIT", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const sockets: Socket[] = [];
  const errors: Error[] = [];
  const closers: Array<() => Promise<unknown>> = [];
  let closing: Promise<unknown> | undefined;
  let timer: NodeJS.Timeout | undefined;

  async function connect(port: number) {
    const socket = createConnection({ host: "127.0.0.1", port });
    sockets.push(socket);
    // O encerramento forçado pelo servidor pode gerar ECONNRESET no cliente.
    socket.on("error", (error) => {
      if (!closing) errors.push(error);
    });
    await once(socket, "connect", { signal: AbortSignal.timeout(3000) });
    return socket;
  }

  try {
    const local = await lab(db, false);
    closers.push(() => local.close());
    const admin = await startAdmin(
      db,
      async () => ({ sources: [], incidents: [] }),
      0,
    );
    closers.push(() => admin.app.close());
    const ports = [
      ...local.urls,
      local.endpoint,
      local.alternateEndpoint,
      admin.url,
    ].map((url) => Number(new URL(url).port));
    expect(ports).toHaveLength(5);
    expect(new Set([...ports, local.smtpPort]).size).toBe(6);
    await Promise.all(ports.map(connect));

    // A saudação comprova que o servidor aceitou a sessão, sem comandos do cliente.
    const smtp = await connect(local.smtpPort);
    const signal = AbortSignal.timeout(3000);
    let greeting = "";
    for await (const [chunk] of on(smtp, "data", {
      signal,
      close: ["close"],
    })) {
      greeting += chunk.toString("ascii");
      if (greeting.includes("\r\n")) break;
    }
    expect(errors).toEqual([]);
    expect(greeting).toMatch(/^220[ -]/);
    for (const socket of sockets) {
      expect(socket.readyState).toBe("open");
      expect(socket.bytesWritten).toBe(0);
    }

    const closed = sockets.map(
      (socket) =>
        new Promise<void>((resolve) => {
          socket.once("close", () => resolve());
          socket.resume();
        }),
    );
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Error("Fechamento excedeu 2 s")), 2000);
    });
    closing = Promise.allSettled([
      ...closers.map((close) => Promise.resolve().then(close)),
      ...closed,
    ]).then((results) => {
      for (const result of results)
        if (result.status === "rejected") throw result.reason;
    });
    await Promise.race([closing, deadline]);
  } finally {
    clearTimeout(timer);
    for (const socket of sockets) socket.destroy();
    try {
      // Se a preparação falhar, fechar também os listeners já iniciados.
      if (!closing) await Promise.allSettled(closers.map((close) => close()));
      else await closing;
    } finally {
      await db.end();
    }
  }
}, 15000);
