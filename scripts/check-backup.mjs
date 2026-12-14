// Synthetic T6 only. Never persist a dump or signing key on the host.
import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import {
  maxBackupSize,
  signBackup,
  verifyBackup,
} from "./backup-integrity.mjs";

function restore([id, target, expected]) {
  if (
    !/^[0-9a-f]{64}$/.test(id) ||
    !["restore_before_delete", "restore_check"].includes(target)
  )
    throw Error();
  const label = execFileSync(
    "docker",
    [
      "inspect",
      "--type=container",
      "--format",
      '{{index .Config.Labels "anticlone.t6"}}',
      id,
    ],
    { encoding: "utf8", timeout: 5000, stdio: "pipe" },
  );
  if (label.trim() !== "synthetic") throw Error();
  function pg(args, input) {
    return execFileSync(
      "docker",
      ["exec", ...(input ? ["-i"] : []), id, ...args],
      {
        input,
        maxBuffer: maxBackupSize,
        timeout: 60000,
        stdio: ["pipe", "pipe", "pipe"],
      },
    );
  }
  const generation = () =>
    pg([
      "psql",
      "-XAtq",
      "-U",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-d",
      "postgres",
      "-c",
      "SELECT generation FROM public.recovery_generation WHERE singleton",
    ])
      .toString()
      .trim();
  if (generation() !== expected) throw Error();
  const archive = pg(["pg_dump", "-U", "postgres", "-Fc", "postgres"]);
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const signature = signBackup(privateKey, expected, archive);
  function expectRejection(candidate, reference) {
    try {
      verifyBackup(publicKey, reference, candidate, signature);
    } catch {
      return;
    }
    throw Error();
  }
  const altered = Buffer.from(archive);
  altered[altered.length - 1] ^= 1;
  expectRejection(altered, expected);
  expectRejection(archive.subarray(0, -1), expected);
  expectRejection(
    archive,
    (expected[0] === "0" ? "1" : "0") + expected.slice(1),
  );
  // Simulate a faulty producer signing only the start of a custom dump.
  const fragment = archive.subarray(0, 6);
  const signedFragment = verifyBackup(
    publicKey,
    expected,
    fragment,
    signBackup(privateKey, expected, fragment),
  );
  const parse = (bytes) =>
    pg(
      ["env", "LC_ALL=C", "pg_restore", "--exit-on-error", "--file=/dev/null"],
      bytes,
    );
  let refused = false;
  try {
    parse(signedFragment);
  } catch (error) {
    if (
      error.status !== 1 ||
      error.signal !== null ||
      error.code ||
      !error.stderr?.toString().startsWith("pg_restore: error:")
    )
      throw error;
    refused = true;
  }
  if (!refused) throw Error();
  const verified = verifyBackup(publicKey, generation(), archive, signature);
  // Parse the entire signed dump as SQL without executing it or logging it.
  parse(verified);
  if (generation() !== expected) throw Error();
  pg(["createdb", "-U", "postgres", "-T", "template0", target]);
  pg(
    [
      "pg_restore",
      "-U",
      "postgres",
      "--exit-on-error",
      "--single-transaction",
      "-d",
      target,
    ],
    verified,
  );
}
try {
  restore(process.argv.slice(2));
  console.log(
    "T6: corrupção, truncamento, fragmento assinado e troca de geração recusados antes da restauração.",
  );
} catch {
  console.error("T6: falha na verificação ou restauração do backup sintético.");
  process.exitCode = 1;
}
