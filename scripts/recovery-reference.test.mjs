import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { test } from "node:test";
import { signReference, verifyReference } from "./recovery-reference.mjs";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const generation = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

test("T6 • referência válida devolve a geração autenticada", () => {
  const challenge = randomBytes(32);
  const original = Buffer.from(challenge);
  const signature = signReference(privateKey, generation, challenge);
  assert.ok(Buffer.isBuffer(signature));
  assert.equal(signature.length, 64);
  assert.equal(
    verifyReference(publicKey, generation, original, signature),
    generation,
  );
  assert.deepEqual(challenge, original);
});

test("T6 • novo desafio rejeita a resposta anterior mesmo com a mesma geração", () => {
  const first = randomBytes(32);
  const next = Buffer.from(first);
  next[31] ^= 1;
  const old = signReference(privateKey, generation, first);
  assert.throws(() => verifyReference(publicKey, generation, next, old), Error);
  const fresh = signReference(privateKey, generation, next);
  assert.equal(verifyReference(publicKey, generation, next, fresh), generation);
});

test("T6 • outra geração válida não aceita a mesma assinatura", () => {
  const challenge = randomBytes(32);
  const signature = signReference(privateKey, generation, challenge);
  const other = generation.slice(0, -1) + "f";
  assert.throws(
    () => verifyReference(publicKey, other, challenge, signature),
    Error,
  );
});

test("T6 • recusa outra chave Ed25519 e papéis de chave invertidos", () => {
  const other = generateKeyPairSync("ed25519");
  const challenge = randomBytes(32);
  const signature = signReference(privateKey, generation, challenge);
  for (const key of [other.publicKey, privateKey]) {
    assert.throws(
      () => verifyReference(key, generation, challenge, signature),
      Error,
    );
  }
  assert.throws(() => signReference(publicKey, generation, challenge), Error);
  const wrongType = generateKeyPairSync("ed448");
  assert.throws(
    () => signReference(wrongType.privateKey, generation, challenge),
    Error,
  );
});

test("T6 • exige UUID v4 canônico minúsculo nas duas operações", () => {
  const challenge = randomBytes(32);
  const signature = signReference(privateKey, generation, challenge);
  for (const invalid of [
    generation.toUpperCase(),
    generation.replace("-4ccc", "-5ccc"),
    generation.replace("-8ddd", "-7ddd"),
    generation.replaceAll("-", ""),
    generation + "\n",
    "00000000-0000-0000-0000-000000000000",
    null,
  ]) {
    assert.throws(() => signReference(privateKey, invalid, challenge), Error);
    assert.throws(
      () => verifyReference(publicKey, invalid, challenge, signature),
      Error,
    );
  }
});

test("T6 • exige desafio Buffer de exatamente 32 bytes nas duas operações", () => {
  const challenge = randomBytes(32);
  const signature = signReference(privateKey, generation, challenge);
  for (const invalid of [
    Buffer.alloc(0),
    challenge.subarray(0, 31),
    Buffer.concat([challenge, Buffer.of(0)]),
    new Uint8Array(challenge),
    challenge.toString("hex"),
    null,
  ]) {
    assert.throws(() => signReference(privateKey, generation, invalid), Error);
    assert.throws(
      () => verifyReference(publicKey, generation, invalid, signature),
      Error,
    );
  }
});

test("T6 • rejeita assinatura adulterada, truncada ou malformada", () => {
  const challenge = randomBytes(32);
  const signature = signReference(privateKey, generation, challenge);
  const altered = Buffer.from(signature);
  altered[0] ^= 1;
  for (const invalid of [
    altered,
    signature.subarray(0, -1),
    Buffer.concat([signature, Buffer.of(0)]),
    signature.toString("hex"),
    null,
  ]) {
    assert.throws(
      () => verifyReference(publicKey, generation, challenge, invalid),
      Error,
    );
  }
});
