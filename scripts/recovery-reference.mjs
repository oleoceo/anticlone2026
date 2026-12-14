// Synthetic T6 authority. A fresh challenge authenticates a response, not the
// synchronization of the authority with the sequence of source deletions.
import { KeyObject, sign, verify } from "node:crypto";

function requireValid(ok) {
  if (!ok) throw Error("Referência de recuperação inválida.");
}

function message(key, type, generation, challenge) {
  requireValid(
    key instanceof KeyObject &&
      key.type === type &&
      key.asymmetricKeyType === "ed25519" &&
      typeof generation === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
        generation,
      ) &&
      Buffer.isBuffer(challenge) &&
      challenge.length === 32,
  );
  return Buffer.concat([
    Buffer.from("anticlone-recovery-reference-v1\\0" + generation + "\\0"),
    challenge,
  ]);
}

export function signReference(key, generation, challenge) {
  return sign(null, message(key, "private", generation, challenge), key);
}

export function verifyReference(key, generation, challenge, signature) {
  requireValid(
    Buffer.isBuffer(signature) &&
      signature.length === 64 &&
      verify(
        null,
        message(key, "public", generation, challenge),
        key,
        signature,
      ),
  );
  return generation;
}
