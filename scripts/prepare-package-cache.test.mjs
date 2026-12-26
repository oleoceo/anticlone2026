import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { artifacts, download } from "./prepare-package-cache.mjs";

const body = Buffer.from("synthetic");
const entry = {
  version: "1.2.3",
  resolved: "https://registry.npmjs.org/@lab/sample/-/sample-1.2.3.tgz",
  integrity: "sha512-" + createHash("sha512").update(body).digest("base64"),
};
function lock(pkg) {
  return {
    lockfileVersion: 3,
    packages: { "": {}, "node_modules/@lab/sample": pkg },
  };
}

test("T6 • valida origem, versão e SHA-512 antes de baixar", () => {
  for (const resolved of [
    "file:../sample.tgz",
    "https://registry.npmjs.org.example.invalid/@lab/sample/-/sample-1.2.3.tgz",
    entry.resolved.replace("1.2.3", "1.2.4"),
    entry.resolved.replace("https:", "http:"),
    entry.resolved + "?other",
  ])
    assert.throws(() => artifacts(lock({ ...entry, resolved })), /Origem/);
  assert.throws(
    () => artifacts(lock({ ...entry, integrity: undefined })),
    /integridade/,
  );
});

test("T6 • somente pacotes opcionais de outra plataforma são dispensados", () => {
  const pkg = { ...entry, os: ["synthetic"] };
  assert.equal(artifacts(lock(pkg)).length, 1);
  assert.equal(artifacts(lock({ ...pkg, optional: true })).length, 0);
});

test("T6 • rejeita redirecionamento e confere bytes sem alterar o lockfile", async () => {
  const source = lock(entry);
  const before = structuredClone(source);
  const [artifact] = artifacts(source);
  const result = await download(artifact, async (url, options) => {
    assert.equal(options.redirect, "error");
    assert.equal(url, entry.resolved);
    return new Response(body);
  });
  assert.deepEqual(result, body);
  assert.deepEqual(source, before);
});

test("T6 • falha fechada para artefato ausente ou adulterado", async () => {
  await assert.rejects(
    download(entry, async () => new Response(null, { status: 404 })),
    /404/,
  );
  await assert.rejects(
    download(entry, async () => new Response("alterado")),
    /SHA-512/,
  );
});
