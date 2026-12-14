// Ephemeral lab signing only. No key discovery, environment variables or network.
import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
} from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

function requireValid(valid) {
  if (!valid) throw new Error();
}
function save(path, data) {
  writeFileSync(path, data, { flag: "wx", mode: 0o600 });
}
function main([action, ...args]) {
  if (action === "keygen") {
    requireValid(args.length === 2);
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    save(args[0], privateKey.export({ type: "pkcs8", format: "pem" }));
    save(args[1], publicKey.export({ type: "spki", format: "pem" }));
    return;
  }
  const [keyPath, revision, archive, signature] = args;
  requireValid(args.length === 4 && /^[a-f0-9]{40}$/.test(revision));
  const bytes = readFileSync(archive);
  requireValid(bytes.length > 0);
  const message = Buffer.concat([
    Buffer.from("anticlone-lab-v1\0" + revision + "\0"),
    bytes,
  ]);
  const pem = readFileSync(keyPath, "utf8");
  if (action === "sign") {
    const key = createPrivateKey(pem);
    requireValid(key.asymmetricKeyType === "ed25519");
    save(signature, sign(null, message, key));
    return;
  }
  requireValid(
    action === "verify" && pem.startsWith("-----BEGIN PUBLIC KEY-----"),
  );
  const key = createPublicKey(pem);
  const proof = readFileSync(signature);
  requireValid(
    key.asymmetricKeyType === "ed25519" &&
      proof.length === 64 &&
      verify(null, message, key, proof),
  );
  // Forward exactly what was verified. Never reopen the archive for extraction.
  process.stdout.write(bytes);
}
try {
  main(process.argv.slice(2));
} catch {
  process.stderr.write(
    "Falha na assinatura ou verificação do pacote de laboratório.\n",
  );
  process.exitCode = 1;
}
