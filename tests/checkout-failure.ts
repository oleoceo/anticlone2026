import { channel } from "node:diagnostics_channel";
import type { FastifyInstance } from "fastify";

export function watchCheckoutFailure() {
  const initialization = channel("fastify.initialization");
  let state: "waiting" | "armed" | "spent" | "disposed" = "waiting";
  let port = 0;

  function onInitialization(message: unknown) {
    const { fastify } = message as { fastify: FastifyInstance };
    fastify.addHook("onRequest", async (request, reply) => {
      // Host sozinho não distingue o listener original de uma cópia.
      if (
        state !== "armed" ||
        request.method !== "GET" ||
        request.raw.url !== "/checkout/premium" ||
        request.protocol !== "http" ||
        request.headers.host !== "127.0.0.1:" + port ||
        request.socket.localAddress !== "127.0.0.1" ||
        request.socket.localPort !== port
      )
        return;

      state = "spent";
      return reply
        .code(503)
        .type("text/plain; charset=utf-8")
        .send("Checkout indisponível");
    });
  }

  initialization.subscribe(onInitialization);
  return {
    arm(original: string): void {
      if (state !== "waiting")
        throw Error("Monitor já utilizado ou descartado.");
      const url = new URL(original);
      const candidate = Number(url.port);
      if (
        url.origin !== original ||
        url.protocol !== "http:" ||
        url.hostname !== "127.0.0.1" ||
        candidate < 32768
      )
        throw new TypeError("Origem local efêmera inválida.");
      port = candidate;
      state = "armed";
    },
    dispose(): void {
      if (state === "disposed") return;
      state = "disposed";
      initialization.unsubscribe(onInitialization);
    },
  };
}
