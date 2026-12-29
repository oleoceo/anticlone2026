import { serviceBinding } from "../shared/service-binding.js";
import type { AddressInfo, Socket } from "node:net";
import { SMTPServer } from "smtp-server";
import { localReceipt, recipient } from "../lab/smtp.js";
import { checkConfigOnly } from "../shared/check-config.js";
import { localDatabase } from "../shared/local-db.js";
import { localConfig, checkInstallation } from "./local-config.js";
import { recordReceipt } from "./attempts.js";

async function main() {
  const checkOnly = checkConfigOnly();
  const { id, copy, port, homologation } = localConfig(true);
  const db = localDatabase();
  db.on("error", () => console.error("Conexão de recibos indisponível."));
  const stop = new Promise<void>((resolve) => {
    for (const signal of ["SIGTERM", "SIGINT"])
      process.on(signal, () => resolve());
  });
  try {
    const mode = process.env.RECEIPT_MODE ?? "local";
    if (mode !== "scoped" && mode !== "local") throw Error();
    if (homologation && mode !== "scoped") throw Error();
    const binding = homologation
      ? serviceBinding(process.env.SERVICE_BINDING, id, copy, homologation)
      : undefined;
    await checkInstallation(
      db,
      id,
      copy,
      mode === "scoped" ? "scoped" : "receipts",
      homologation,
      binding?.project,
    );
    if (checkOnly) {
      console.log("OK");
      return;
    }
    async function confirm(token: string) {
      if (mode === "local") return recordReceipt(db, id, token, copy);
      const result = await db.query(
        "SELECT receipt_service.confirm($1,$2,$3) AS accepted",
        [id, copy, token],
      );
      return result.rows[0]?.accepted === true;
    }
    const limit = 64 * 1024;
    const refused = () =>
      Object.assign(new Error("Mensagem recusada"), { responseCode: 550 });
    const sockets = new Set<Socket>();
    const writes = new Set<Promise<void>>();
    let closing = false;
    const smtp = new SMTPServer({
      name: "receipts.example.test",
      disabledCommands: ["AUTH", "STARTTLS"],
      disableReverseLookup: true,
      closeTimeout: 1000,
      socketTimeout: 5000,
      maxClients: 16,
      size: limit,
      onMailFrom(address, _, done) {
        done(address.address === "worker@example.test" ? null : refused());
      },
      onRcptTo(address, session, done) {
        done(
          address.address === recipient && !session.envelope.rcptTo.length
            ? null
            : refused(),
        );
      },
      onData(stream, _, done) {
        let bytes = 0,
          header = "";
        stream.on("data", (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes <= limit && !header.includes("\r\n\r\n"))
            header = (header + chunk.toString("latin1"))
              .split(/(\r\n\r\n)/, 2)
              .join("");
        });
        stream.once("end", () => {
          const receipt = localReceipt(header);
          if (
            closing ||
            !header.endsWith("\r\n\r\n") ||
            /^Message-ID:[^\r\n]*\r?\n[ \t]/im.test(header) ||
            bytes > limit ||
            stream.sizeExceeded ||
            !receipt ||
            receipt.test ||
            header.match(/^Message-ID:/gim)?.length !== 1
          )
            return done(refused());
          const write = confirm(receipt.id).then(
            (ok) => done(ok ? null : refused()),
            () =>
              done(
                Object.assign(new Error("Recibo indisponível"), {
                  responseCode: 451,
                }),
              ),
          );
          writes.add(write);
          void write.finally(() => writes.delete(write));
        });
      },
    });
    smtp.server.on("connection", (socket) => {
      sockets.add(socket);
      socket.once("close", () => sockets.delete(socket));
    });
    try {
      await new Promise<void>((resolve, reject) => {
        smtp.once("error", reject);
        smtp.listen(port, "127.0.0.1", () => {
          smtp.off("error", reject);
          resolve();
        });
      });
      console.log((smtp.server.address() as AddressInfo).port);
      await Promise.race([
        stop,
        new Promise<never>((_, reject) => smtp.once("error", reject)),
      ]);
    } finally {
      closing = true;
      if (smtp.server.listening)
        await new Promise<void>((resolve) => {
          smtp.server.once("close", resolve);
          smtp.close(() => {
            for (const socket of sockets) socket.destroy();
          });
        });
      await Promise.allSettled(writes);
    }
  } finally {
    await db.end();
  }
}
main().catch(() => {
  console.error("Coletor local indisponível.");
  process.exitCode = 1;
});
