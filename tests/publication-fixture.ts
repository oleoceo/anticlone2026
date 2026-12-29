import { KeyObject, verify } from "node:crypto";
import { parseHttpsDestination } from "../apps/shared/https-destination.js";

export type Publication = {
  project: string;
  installation: string;
  original: string;
  copy: string;
  path: string;
  sha256: string;
  nonce: string;
  issuedAt: number;
  expiresAt: number;
};

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function isUuid(value: unknown): boolean {
  return (
    typeof value === "string" && value.length === 36 && UUID_V4.test(value)
  );
}

function isTestOrigin(value: unknown): boolean {
  return (
    typeof value === "string" &&
    value.endsWith(".test") &&
    parseHttpsDestination(value)?.origin === value
  );
}

export function verifyPublication(
  raw: string,
  signature: Buffer,
  key: KeyObject,
  expected: Omit<Publication, "issuedAt" | "expiresAt">,
  now: number,
  revoked: ReadonlySet<string>,
  used: Set<string>,
): boolean {
  if (
    typeof raw !== "string" ||
    !Buffer.isBuffer(signature) ||
    signature.length !== 64 ||
    !(key instanceof KeyObject) ||
    key.type !== "public" ||
    key.asymmetricKeyType !== "ed25519" ||
    !Number.isSafeInteger(now)
  )
    return false;

  try {
    const {
      project,
      installation,
      original,
      copy,
      path,
      sha256,
      nonce,
      issuedAt,
      expiresAt,
    } = JSON.parse(raw) as Publication;
    const canonical = JSON.stringify({
      project,
      installation,
      original,
      copy,
      path,
      sha256,
      nonce,
      issuedAt,
      expiresAt,
    });

    if (
      raw !== canonical ||
      !isUuid(project) ||
      !isUuid(installation) ||
      !isUuid(nonce) ||
      !isTestOrigin(original) ||
      !isTestOrigin(copy) ||
      original === copy ||
      path !== "/" ||
      typeof sha256 !== "string" ||
      sha256.length !== 64 ||
      !/^[0-9a-f]{64}$/.test(sha256) ||
      !Number.isSafeInteger(issuedAt) ||
      !Number.isSafeInteger(expiresAt) ||
      expiresAt - issuedAt > 60_000 ||
      now < issuedAt ||
      now >= expiresAt ||
      project !== expected.project ||
      installation !== expected.installation ||
      original !== expected.original ||
      copy !== expected.copy ||
      path !== expected.path ||
      sha256 !== expected.sha256 ||
      nonce !== expected.nonce ||
      revoked.has(nonce) ||
      used.has(nonce) ||
      !verify(null, Buffer.from(raw, "utf8"), key, signature)
    )
      return false;

    used.add(nonce);
    return true;
  } catch {
    return false;
  }
}
