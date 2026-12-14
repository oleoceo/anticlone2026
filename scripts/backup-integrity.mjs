import { KeyObject, sign, verify } from "node:crypto";

export const maxBackupSize = 64 * 1024 * 1024;
function requireValid(ok) {
  if (!ok) throw new Error("Backup local inválido.");
}

function message(key, type, generation, bytes) {
  requireValid(
    key instanceof KeyObject &&
      key.type === type &&
      key.asymmetricKeyType === "ed25519",
  );
  requireValid(
    typeof generation === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
        generation,
      ),
  );
  requireValid(
    Buffer.isBuffer(bytes) && bytes.length > 5 && bytes.length <= maxBackupSize,
  );
  const header = Buffer.from("anticlone-pg17-lab-v1\0" + generation + "\0");
  const data = Buffer.concat([header, bytes]);
  requireValid(
    data
      .subarray(header.length, header.length + 5)
      .equals(Buffer.from("PGDMP")),
  );
  return { data, offset: header.length };
}

export function signBackup(privateKey, generation, bytes) {
  return sign(
    null,
    message(privateKey, "private", generation, bytes).data,
    privateKey,
  );
}
export function verifyBackup(publicKey, generation, bytes, signature) {
  const { data, offset } = message(publicKey, "public", generation, bytes);
  requireValid(
    Buffer.isBuffer(signature) &&
      signature.length === 64 &&
      verify(null, data, publicKey, signature),
  );
  return data.subarray(offset);
}
