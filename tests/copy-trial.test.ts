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

it("T5 • mede a chegada à cópia e preserva o CTA após o prazo da página", async () => {
  const original = "http://127.0.0.1:4330",
    copy = "http://127.0.0.1:4331";
  let time = 0;
  const trial = copyTrials([original, copy], () => time);
  const app = Fastify();
  app.get("/*", (req, reply) => trial.serve(req, reply, req.url.split("?")[0]));
  const input = {
    path: "/",
    source: "/checkout",
    page: original + "/?mode=manual",
    conversion: original + "/checkout/basico",
    active: () => true,
  };
  const get = (url: string) =>
    app.inject({
      method: "GET",
      url: url.replace(copy, ""),
      headers: { host: "127.0.0.1:4331" },
    });
  try {
    const first = trial.start(input)!;
    time = 999.9999;
    const early = await get(first);
    expect(early.statusCode).toBe(303);
    expect(early.headers.location).toBe(input.page);
    expect(early.headers["server-timing"]).toBe("trial-arrival;dur=999.999");
    time = 2000;
    const second = trial.start(input)!;
    time = 3000;
    const late = await get(second);
    expect(late.statusCode).toBe(200);
    expect(late.headers.location).toBeUndefined();
    expect(late.body).toContain("Prazo de página vencido");
    expect((await get(second)).statusCode).toBe(410);
    const link = late.body.match(/href="([^"]+)"/)![1];
    time += 5000;
    const click = await get(link);
    expect(click.statusCode).toBe(303);
    expect(click.headers.location).toBe(input.conversion);
    expect((await get(link)).statusCode).toBe(410);
    let active = true;
    const pending = trial.start({ ...input, active: () => active })!;
    time += 1100;
    const expiredOffer = await get(pending);
    const expiredLink = expiredOffer.body.match(/href="([^"]+)"/)![1];
    active = false;
    expect((await get(expiredLink)).statusCode).toBe(410);
    for (const delta of [1001, -1, NaN]) {
      time = 5000;
      const url = trial.start({ ...input, conversion: null })!;
      time += delta;
      const result = await get(url);
      expect(result.statusCode).toBe(200);
      expect(result.headers.location).toBeUndefined();
      expect(result.body).toContain("não foi redirecionada");
    }
  } finally {
    await app.close();
  }
});
