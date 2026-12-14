// Synthetic T6 only. Never persist a dump or signing key on the host.
import { readFileSync } from "node:fs";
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
  function create(db) {
    if (generation() !== expected) throw Error();
    pg(["createdb", "-U", "postgres", "-T", "template0", db]);
  }
  const sql = (db, input) =>
    pg(
      ["psql", "-XAtq", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-d", db],
      Buffer.from(input),
    );
  function replay(db) {
    if (generation() !== expected) throw Error();
    const atomic = db !== "restore_control";
    pg(
      [
        "env",
        "LC_ALL=C",
        "pg_restore",
        "-U",
        "postgres",
        "--exit-on-error",
        ...(atomic ? ["--single-transaction"] : []),
        "-d",
        db,
      ],
      verified,
    );
  }

  if (target === "restore_check") {
    // Only the disposable source database loses access. template1 stays reachable.
    function withoutSource(operation) {
      const admin = (command) => sql("template1", command);
      try {
        admin("ALTER DATABASE postgres ALLOW_CONNECTIONS false");
        try {
          operation();
        } catch (error) {
          if (
            error.status === 2 &&
            !error.signal &&
            !error.code &&
            error.stderr
              ?.toString()
              .includes(
                'database "postgres" is not currently accepting connections',
              )
          )
            return;
          throw error;
        }
        throw Error("Operação aceita sem conferir geração");
      } finally {
        admin("ALTER DATABASE postgres ALLOW_CONNECTIONS true");
      }
    }
    withoutSource(() => create(target));
    create(target);
    withoutSource(() => replay(target));
    if (
      sql(
        target,
        "SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace",
      )
        .toString()
        .trim() !== "0"
    )
      throw Error();
    console.log("T6: criação e restauração bloqueadas sem acesso à origem.");
    const assertions = readFileSync(
      new URL("./verify-rollback.sql", import.meta.url),
    );
    for (const db of ["restore_control", target]) {
      if (db !== target) create(db);
      // Block the post-data index from migration 021 after COPY has run.
      sql(
        db,
        `CREATE TABLE public.endpoint_history_recent(marker integer);
        INSERT INTO public.endpoint_history_recent VALUES (77);`,
      );
      let conflict = false;
      try {
        replay(db);
      } catch (error) {
        const diagnostic = error.stderr?.toString().replace(/\s+/g, " ") ?? "";
        if (
          error.status !== 1 ||
          error.signal !== null ||
          error.code ||
          !diagnostic.includes(
            'pg_restore: error: could not execute query: ERROR: relation "endpoint_history_recent" already exists',
          ) ||
          !diagnostic.includes(
            "CREATE INDEX endpoint_history_recent ON public.endpoint_history",
          )
        )
          throw error;
        conflict = true;
      }
      if (!conflict) throw Error();
      sql(db, assertions);
    }
    console.log(
      "T6: conflito após carga confirmado no controle e revertido no destino transacional.",
    );
    sql(
      target,
      `CREATE SCHEMA t6_fixture;
       ALTER TABLE public.endpoint_history_recent SET SCHEMA t6_fixture;`,
    );
  } else create(target);
  replay(target);
  if (target === "restore_check") {
    const result = sql(
      target,
      `SELECT array_agg(marker) = ARRAY[77]
      AND EXISTS (SELECT FROM pg_index WHERE indexrelid='public.endpoint_history_recent'::regclass
        AND indrelid='public.endpoint_history'::regclass AND indisvalid)
      FROM t6_fixture.endpoint_history_recent;`,
    );
    if (result.toString().trim() !== "t") throw Error();
    console.log(
      "T6: nova tentativa no mesmo banco restaurou o índice e preservou a sentinela.",
    );
  }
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
