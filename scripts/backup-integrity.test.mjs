import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import { signBackup, verifyBackup } from "./backup-integrity.mjs";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const generation = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

function dump() {
  return Buffer.concat([
    Buffer.from("PGDMP"),
    Buffer.from([0, 0xff, 0x80, 10, 0]),
  ]);
}

test("T6 • devolve os bytes autenticados em cópia independente", () => {
  const bytes = dump();
  const signature = signBackup(privateKey, generation, bytes);
  assert.ok(Buffer.isBuffer(signature));
  assert.equal(signature.length, 64);
  const verified = verifyBackup(publicKey, generation, bytes, signature);
  assert.ok(Buffer.isBuffer(verified));
  assert.deepEqual(verified, dump());
  verified[5] ^= 1;
  assert.deepEqual(bytes, dump());
  const again = verifyBackup(publicKey, generation, bytes, signature);
  bytes.fill(0);
  assert.deepEqual(again, dump());
});

test("T6 • vincula a assinatura à geração e à chave de confiança", () => {
  const bytes = dump();
  const signature = signBackup(privateKey, generation, bytes);
  const otherGeneration = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeef";
  const other = generateKeyPairSync("ed25519");
  assert.throws(
    () => verifyBackup(publicKey, otherGeneration, bytes, signature),
    Error,
  );
  assert.throws(
    () => verifyBackup(other.publicKey, generation, bytes, signature),
    Error,
  );
  const wrongSignature = signBackup(other.privateKey, generation, bytes);
  assert.throws(
    () => verifyBackup(publicKey, generation, bytes, wrongSignature),
    Error,
  );
});

test("T6 • recusa alteração de um bit, truncamento e acréscimo após o cabeçalho", () => {
  const bytes = dump();
  const signature = signBackup(privateKey, generation, bytes);
  const changed = Buffer.from(bytes);
  changed[6] ^= 1;
  for (const altered of [
    changed,
    bytes.subarray(0, -1),
    Buffer.concat([bytes, Buffer.of(0)]),
  ]) {
    assert.throws(
      () => verifyBackup(publicKey, generation, altered, signature),
      Error,
    );
  }
});

test("T6 • recusa assinatura corrompida, incompleta, vazia ou com sufixo", () => {
  const bytes = dump();
  const signature = signBackup(privateKey, generation, bytes);
  const changed = Buffer.from(signature);
  changed[0] ^= 1;
  for (const invalid of [
    changed,
    signature.subarray(0, -1),
    Buffer.alloc(0),
    Buffer.concat([signature, Buffer.of(0)]),
  ]) {
    assert.throws(
      () => verifyBackup(publicKey, generation, bytes, invalid),
      Error,
    );
  }
});

test("T6 • exige geração UUID v4 minúscula na assinatura e na verificação", () => {
  const bytes = dump();
  const signature = signBackup(privateKey, generation, bytes);
  for (const invalid of [
    generation.toUpperCase(),
    generation.replace("-4ccc", "-5ccc"),
    generation.replace("-8ddd", "-7ddd"),
    generation.slice(1),
    generation + "\n",
    "",
  ]) {
    assert.throws(() => signBackup(privateKey, invalid, bytes), Error);
    assert.throws(
      () => verifyBackup(publicKey, invalid, bytes, signature),
      Error,
    );
  }
});

test("T6 • exige Buffer com PGDMP inicial e conteúdo após o cabeçalho", () => {
  const bytes = dump();
  const signature = signBackup(privateKey, generation, bytes);
  for (const invalid of [
    Buffer.alloc(0),
    Buffer.from("PGDM"),
    Buffer.from("PGDMP"),
    Buffer.from("PGDMXpayload"),
    Buffer.from("xPGDMPpayload"),
    new Uint8Array(bytes),
    "PGDMPpayload",
  ]) {
    assert.throws(() => signBackup(privateKey, generation, invalid), Error);
    assert.throws(
      () => verifyBackup(publicKey, generation, invalid, signature),
      Error,
    );
  }
});

test("T6 • exige KeyObjects Ed25519 nos papéis corretos e assinatura Buffer", () => {
  const bytes = dump();
  const signature = signBackup(privateKey, generation, bytes);
  const other = generateKeyPairSync("ed448");
  assert.throws(() => signBackup(publicKey, generation, bytes), Error);
  assert.throws(() => signBackup(other.privateKey, generation, bytes), Error);
  for (const key of [
    privateKey,
    other.publicKey,
    publicKey.export({ format: "pem", type: "spki" }),
  ]) {
    assert.throws(() => verifyBackup(key, generation, bytes, signature), Error);
  }
  assert.throws(
    () => verifyBackup(publicKey, generation, bytes, new Uint8Array(signature)),
    Error,
  );
});
