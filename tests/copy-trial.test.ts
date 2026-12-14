import Fastify from "fastify";
import { expect, it } from "vitest";
import { copyTrials } from "../apps/lab/copy-trial.js";

it("T5 • ensaio vinculado à instância, rota, autorização e clique único", async () => {
  const original = "http://127.0.0.1:4330",
    copy = "http://127.0.0.1:4331";
  const trial = copyTrials([original, copy]);
  const app = Fastify();
  app.get("/*", (req, reply) => trial.serve(req, reply, req.url.split("?")[0]));
  let active = true;
  const input = {
    path: "/vendas",
    source: "/checkout",
    page: null,
    conversion: original + "/checkout/basico",
    active: () => active,
  };
  const get = (url: string, host = "127.0.0.1:4331") =>
    app.inject({
      method: "GET",
      url: url.replace(copy, ""),
      headers: { host },
    });
  try {
    for (const conversion of [
      copy + "/checkout",
      original + "/checkout?extra=1",
      "http://127.0.0.1:4000/checkout",
      "https://example.test/checkout",
    ])
      expect(trial.start({ ...input, conversion })).toBeNull();
    const first = trial.start(input)!;
    expect((await get(first, "127.0.0.1:4330")).statusCode).toBe(410);
    expect((await get(first + "&x=1")).statusCode).toBe(410);
    expect((await get(first.replace("/vendas", "/"))).statusCode).toBe(410);
    const offer = await get(first);
    expect(offer.statusCode).toBe(200);
    expect(offer.headers["cache-control"]).toBe("no-store");
    const link = offer.body.match(/href="([^"]+)"/)![1];
    active = false;
    expect((await get(link)).statusCode).toBe(410);
    expect(trial.start(input)).toBeNull();
    active = true;
    expect((await get(link)).statusCode).toBe(410);
  } finally {
    await app.close();
  }
});
