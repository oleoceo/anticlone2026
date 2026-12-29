import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { closeResources } from "./close-resources.js";
import { startHttpsFixture } from "./https-fixture.js";
import { verifyPublication, type Publication } from "./publication-fixture.js";

const digest = (html: string | Buffer) =>
  createHash("sha256").update(html).digest("hex");

test("T5 • publicação sintética vincula o HTML da cópia a um desafio de uso único", async () => {
  const cleanup: Array<() => Promise<unknown>> = [];
  try {
    const html = await readFile("landingpage/index.html");
    const expected = {
      project: randomUUID(),
      installation: randomUUID(),
      original: "https://original.example.test",
      copy: "https://copy.example.test",
      path: "/",
      sha256: digest(html),
      nonce: randomUUID(),
    };
    let changed = false;
    const site = await startHttpsFixture(
      new URL(expected.copy).hostname,
      cleanup,
      async (req, res) => {
        if (req.method !== "GET" || req.url !== "/") {
          res.writeHead(404).end();
          return;
        }
        res
          .writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
          .end(changed ? Buffer.concat([html, Buffer.from(" ")]) : html);
      },
    );
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const now = Date.now();
    async function observe() {
      const response = await site.probe(expected.path, { origin: null });
      expect(response.status).toBe(200);
      return {
        ...expected,
        sha256: digest(response.body),
        issuedAt: now,
        expiresAt: now + 60000,
      };
    }
    const used = new Set<string>(),
      revoked = new Set<string>();
    const signed = (raw: string) => sign(null, Buffer.from(raw), privateKey);
    function accept(
      raw: string,
      at = now,
      signature = signed(raw),
      key = publicKey,
    ) {
      return verifyPublication(
        raw,
        signature,
        key,
        expected,
        at,
        revoked,
        used,
      );
    }
    const evidence: Publication = await observe();
    const raw = JSON.stringify(evidence);
    expect(evidence.sha256).toBe(expected.sha256);
    for (const copy of [
      expected.original,
      "https://copy.invalid",
      "http://copy.example.test",
      "https://copy.example.test:443",
      "https://copy.example.test/path",
    ]) {
      const invalid = JSON.stringify({ ...evidence, copy });
      expect(
        verifyPublication(
          invalid,
          signed(invalid),
          publicKey,
          { ...expected, copy },
          now,
          revoked,
          used,
        ),
      ).toBe(false);
    }
    changed = true;
    expect(accept(JSON.stringify(await observe()))).toBe(false);
    expect(accept(raw, now - 1)).toBe(false);
    expect(accept(raw, now + 60000)).toBe(false);
    expect(
      accept(raw, now, signed(raw), generateKeyPairSync("ed25519").publicKey),
    ).toBe(false);
    expect(accept(raw, now, signed(raw + " "))).toBe(false);
    for (const patch of [
      { project: randomUUID() },
      { installation: randomUUID() },
      { original: expected.copy },
      { copy: "https://other.example.test" },
      { path: "/vendas" },
      { nonce: randomUUID() },
      { expiresAt: now + 60001 },
      { issuedAt: now + 1 },
      { extra: true },
    ]) {
      expect(accept(JSON.stringify({ ...evidence, ...patch }))).toBe(false);
    }
    for (const invalid of ["{}", raw + " ", raw.replace("{", '{"path":"/",')])
      expect(accept(invalid)).toBe(false);
    revoked.add(expected.nonce);
    expect(accept(raw)).toBe(false);
    expect(used.size).toBe(0);
    // New challenge after revocation, never clear the revocation ledger.
    expected.nonce = randomUUID();
    changed = false;
    const fresh = JSON.stringify(await observe());
    expect(accept(fresh)).toBe(true);
    expect(accept(fresh)).toBe(false);
    expect([...used]).toEqual([expected.nonce]);
  } finally {
    await closeResources(cleanup);
  }
});
