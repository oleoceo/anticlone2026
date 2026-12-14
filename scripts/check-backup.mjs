// Synthetic T6 only. Never persist a dump or signing key on the host.
import { readFileSync } from "node:fs";
import { promisify } from "node:util";
import { execFile, execFileSync } from "node:child_process";
import { signReference, verifyReference } from "./recovery-reference.mjs";
import { randomBytes, generateKeyPairSync } from "node:crypto";
import {
  maxBackupSize,
  signBackup,
  verifyBackup,
} from "./backup-integrity.mjs";

async function restore([id, target, expected, prior, witnessId]) {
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
  function pg(args, input, container = id) {
    return execFileSync(
      "docker",
      ["exec", ...(input ? ["-i"] : []), container, ...args],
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
  const sql = (db, input, container = id, role = "postgres") =>
    pg(
      ["psql", "-XAtq", "-U", role, "-v", "ON_ERROR_STOP=1", "-d", db],
      Buffer.from(input),
      container,
    );
  const structureSql = readFileSync(
    new URL("./restore-structure.sql", import.meta.url),
  );
  const structure = (db) => {
    const hash = sql(db, structureSql).toString().trim();
    if (!/^[a-f0-9]{64}$/.test(hash)) throw Error();
    return hash;
  };
  // In-memory reference from the quiescent synthetic source before isolation.
  const expectedStructure = structure("postgres");
  class StructureMismatch extends Error {}
  function checkStructure(db) {
    if (structure(db) !== expectedStructure) throw new StructureMismatch();
  }
  function replay(
    db,
    reference = generation,
    bytes = verified,
    required = expected,
  ) {
    if (reference() !== required) throw Error();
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
      bytes,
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
    // Publish independently of the archive in this quiescent synthetic cluster.
    const authority = generateKeyPairSync("ed25519");
    const witness = "recovery_witness";
    if (!/^[0-9a-f]{64}$/.test(witnessId) || id === witnessId) throw Error();
    const profile = () =>
      execFileSync(
        "docker",
        [
          "inspect",
          "--type=container",
          "--format",
          '{{index .Config.Labels "anticlone.t6"}} {{.HostConfig.NetworkMode}}',
          witnessId,
        ],
        { encoding: "utf8", timeout: 5000, stdio: "pipe" },
      );
    if (profile().trim() !== "witness none") throw Error();
    const witnessAdmin = (command) => sql("postgres", command, witnessId);
    const identity = "SELECT system_identifier FROM pg_control_system()";
    const primary = sql("postgres", identity).toString().trim();
    const separate = witnessAdmin(identity).toString().trim();
    if (
      !/^\d+$/.test(primary) ||
      !/^\d+$/.test(separate) ||
      primary === separate
    )
      throw Error();
    witnessAdmin("CREATE DATABASE recovery_witness TEMPLATE template0");
    function restartWitness(saved, activeXid) {
      const started = () =>
        witnessAdmin("SELECT extract(epoch FROM pg_postmaster_start_time())")
          .toString()
          .trim();
      const before = started();
      if (
        profile().trim() !== "witness none" ||
        witnessAdmin(identity).toString().trim() !== separate ||
        readWitness() !== saved
      )
        throw Error();
      if (
        activeXid &&
        witnessSql(activePublisher).toString().trim() !== activeXid
      )
        throw Error();
      execFileSync(
        "docker",
        [
          "restart",
          ...(activeXid ? ["--signal", "SIGKILL"] : ["--time", "10"]),
          witnessId,
        ],
        {
          timeout: 30000,
          stdio: "pipe",
        },
      );
      if (profile().trim() !== "witness none") throw Error();
      pg(
        [
          "sh",
          "-ec",
          "for i in $(seq 1 30); do if pg_isready -h 127.0.0.1 -U postgres -q; then exit 0; fi; sleep 1; done; exit 1",
        ],
        undefined,
        witnessId,
      );
      if (
        started() === before ||
        witnessAdmin(identity).toString().trim() !== separate ||
        readWitness() !== saved
      )
        throw Error();
      witnessSql(
        readFileSync(new URL("./check-witness-roles.sql", import.meta.url)),
      );
      if (readWitness() !== saved) throw Error();
      console.log(
        "T6: PG17 de referência reiniciado com identidade, geração e permissões preservadas.",
      );
    }
    const witnessSql = (command) => sql(witness, command, witnessId);
    console.log("T6: referência em cluster PG17 distinto sem rede.");
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
        prior,
      ) ||
      prior === expected
    )
      throw Error();
    witnessSql(`CREATE TABLE trusted(singleton boolean PRIMARY KEY CHECK(singleton), generation uuid NOT NULL);
        INSERT INTO trusted VALUES(true,'${prior}');
        CREATE ROLE witness_reader LOGIN;
        CREATE ROLE witness_publisher LOGIN;
        GRANT USAGE ON SCHEMA public TO witness_reader,witness_publisher;
        GRANT SELECT(singleton,generation) ON public.trusted TO witness_reader,witness_publisher;
        GRANT UPDATE(generation) ON public.trusted TO witness_publisher;`);
    // Local Unix socket in the network-isolated synthetic cluster.
    const readWitness = () =>
      sql(
        witness,
        "\\set VERBOSITY sqlstate\nSELECT generation FROM public.trusted WHERE singleton",
        witnessId,
        "witness_reader",
      )
        .toString()
        .trim();
    const publication = (base, value) =>
      `UPDATE public.trusted SET generation='${value}' WHERE singleton AND generation='${base}' RETURNING generation`;
    function attemptPublication(base, value) {
      return sql(
        witness,
        publication(base, value),
        witnessId,
        "witness_publisher",
      )
        .toString()
        .trim();
    }
    witnessSql(
      readFileSync(new URL("./check-witness-roles.sql", import.meta.url)),
    );
    if (readWitness() !== prior) throw Error();
    console.log(
      "T6: leitor e publicador da referência validados com rollback.",
    );
    function reference(previous) {
      const challenge = randomBytes(32);
      const current = readWitness();
      if (
        previous &&
        (current !== expected || challenge.equals(previous.challenge))
      )
        throw Error();
      const proof = previous
        ? previous.proof
        : signReference(authority.privateKey, current, challenge);
      return verifyReference(authority.publicKey, expected, challenge, proof);
    }
    const offline = "restore_offline";
    const state = readFileSync(
      new URL("./diagnostic-state.sql", import.meta.url),
    );
    const inspect = readFileSync(
      new URL("./verify-removal.sql", import.meta.url),
    );
    const digest = sql("postgres", state).toString().trim();
    const admin = (command) => sql("template1", command);
    // Re-export the pre-deletion fixture, with a new signature under the same test key.
    const oldDb = "restore_before_delete";
    if (
      sql(
        oldDb,
        "SELECT generation FROM public.recovery_generation WHERE singleton",
      )
        .toString()
        .trim() !== prior
    )
      throw Error();
    const oldArchive = pg(["pg_dump", "-U", "postgres", "-Fc", oldDb]);
    const oldSignature = signBackup(privateKey, prior, oldArchive);
    parse(verifyBackup(publicKey, prior, oldArchive, oldSignature));
    // Only this T6 client in the disposable destination can be terminated.
    const labelProbe = "t6_" + randomBytes(16).toString("hex");
    const probeFilter = `datname='restore_offline' AND application_name='${labelProbe}'
      AND backend_type='client backend' AND usename='postgres' AND wait_event='PgSleep'`;
    let probePid;
    function openProbe() {
      execFileSync(
        "docker",
        [
          "exec",
          "-d",
          "-e",
          "PGAPPNAME=" + labelProbe,
          id,
          "psql",
          "-Xq",
          "-U",
          "postgres",
          "-d",
          offline,
          "-c",
          "SELECT pg_sleep(60)",
        ],
        { timeout: 10000, stdio: "pipe" },
      );
      for (let i = 0; i < 30; i++) {
        const pid = admin(
          `SELECT pid FROM pg_stat_activity WHERE ${probeFilter}`,
        )
          .toString()
          .trim();
        if (/^[1-9][0-9]*$/.test(pid)) {
          probePid = pid;
          return;
        }
        admin("SELECT pg_sleep(0.1)");
      }
      throw Error("Sessão sintética ausente");
    }
    function restoreOffline(candidate, proof, beforeRelease) {
      const bytes = verifyBackup(publicKey, reference(), candidate, proof);
      admin("CREATE DATABASE restore_offline TEMPLATE template0");
      try {
        admin("REVOKE CONNECT ON DATABASE restore_offline FROM PUBLIC");
        replay(offline, reference, bytes);
        checkStructure(offline);
        if (
          sql(
            offline,
            "SELECT generation FROM public.recovery_generation WHERE singleton",
          )
            .toString()
            .trim() !== reference()
        )
          throw Error();
        sql(offline, inspect);
        if (sql(offline, state).toString().trim() !== digest) throw Error();
        const previous = beforeRelease?.();
        checkStructure(offline);
        reference(previous);
      } catch (error) {
        admin("ALTER DATABASE restore_offline ALLOW_CONNECTIONS false");
        if (probePid) {
          const stopped = admin(
            `SELECT pg_terminate_backend(pid,5000) FROM pg_stat_activity WHERE pid=${probePid} AND ${probeFilter}`,
          );
          if (stopped.toString().trim() !== "t")
            throw Error("Sessão sintética não encerrada");
          probePid = undefined;
          console.log(
            "T6: sessão sintética ativa encerrada após bloqueio do destino.",
          );
        }
        throw error;
      }
    }
    function assertBlocked() {
      if (
        admin(
          "SELECT datallowconn FROM pg_database WHERE datname='restore_offline'",
        )
          .toString()
          .trim() !== "f"
      )
        throw Error();
      if (
        admin(
          "SELECT count(*) FROM pg_stat_activity WHERE datname='restore_offline' AND backend_type='client backend'",
        )
          .toString()
          .trim() !== "0"
      )
        throw Error();
      assertConnectionRefused(offline);
    }
    function assertConnectionRefused(db) {
      let refused = false;
      try {
        sql(db, "SELECT 1");
      } catch (error) {
        if (
          error.status !== 2 ||
          error.signal ||
          error.code ||
          !error.stderr
            ?.toString()
            .includes(`database "${db}" is not currently accepting connections`)
        )
          throw error;
        refused = true;
      }
      if (!refused) throw Error();
    }
    function rejectStructureDrift() {
      let changed = false;
      let rejected = false;
      try {
        restoreOffline(archive, signature, () => {
          sql(
            offline,
            "CREATE FUNCTION public.t6_unexpected() RETURNS integer LANGUAGE sql AS 'SELECT 1'",
          );
          changed = true;
        });
      } catch (error) {
        if (!changed || !(error instanceof StructureMismatch)) throw error;
        rejected = true;
      }
      if (!rejected) throw Error();
      assertBlocked();
      admin("ALTER DATABASE restore_offline RENAME TO structure_quarantine");
      console.log("T6: divergência estrutural na liberação isolou o destino.");
    }
    function rejectRepeatedProof() {
      let supplied = false;
      let rejected = false;
      try {
        restoreOffline(archive, signature, () => {
          const challenge = randomBytes(32);
          const proof = signReference(
            authority.privateKey,
            expected,
            challenge,
          );
          verifyReference(authority.publicKey, expected, challenge, proof);
          supplied = true;
          return { challenge, proof };
        });
      } catch (error) {
        if (
          !supplied ||
          error.message !== "Referência de recuperação inválida."
        )
          throw error;
        rejected = true;
      }
      if (!rejected) throw Error();
      assertBlocked();
      admin("ALTER DATABASE restore_offline RENAME TO replay_quarantine");
    }
    function revokeReader() {
      let revoked = false;
      let denied = false;
      try {
        restoreOffline(archive, signature, () => {
          openProbe();
          witnessSql(
            "REVOKE SELECT(generation) ON public.trusted FROM witness_reader",
          );
          revoked = true;
          if (
            witnessSql(
              "SELECT has_column_privilege('witness_reader','public.trusted','generation','SELECT')",
            )
              .toString()
              .trim() !== "f"
          )
            throw Error();
        });
      } catch (error) {
        if (
          !revoked ||
          error.status !== 3 ||
          error.signal ||
          error.code ||
          !/:\s+42501\s*$/.test(error.stderr?.toString() ?? "")
        )
          throw error;
        denied = true;
      } finally {
        if (revoked)
          witnessSql(
            "GRANT SELECT(generation) ON public.trusted TO witness_reader",
          );
      }
      if (!denied || probePid || readWitness() !== expected) throw Error();
      assertBlocked();
      admin("ALTER DATABASE restore_offline RENAME TO reader_quarantine");
      console.log(
        "T6: acesso do leitor revogado, restauração bloqueada e sessão encerrada.",
      );
    }
    function loseWitness() {
      let interrupted = false;
      let rejected = false;
      try {
        restoreOffline(archive, signature, () => {
          openProbe();
          witnessAdmin(
            "ALTER DATABASE recovery_witness ALLOW_CONNECTIONS false",
          );
          interrupted = true;
        });
      } catch (error) {
        if (
          !interrupted ||
          error.status !== 2 ||
          error.signal ||
          error.code ||
          !error.stderr
            ?.toString()
            .includes(
              'database "recovery_witness" is not currently accepting connections',
            )
        )
          throw error;
        rejected = true;
      } finally {
        witnessAdmin("ALTER DATABASE recovery_witness ALLOW_CONNECTIONS true");
      }
      if (!rejected || probePid) throw Error();
      assertBlocked();
      console.log(
        "T6: perda da referência na conferência final bloqueou o destino.",
      );
    }
    function recoverDeletion(next) {
      checkStructure("deletion_replica");
      const snapshot = sql("deletion_replica", state).toString().trim();
      if (!/^[a-f0-9]{64}$/.test(snapshot)) throw Error();
      const fresh = pg([
        "pg_dump",
        "-U",
        "postgres",
        "-Fc",
        "deletion_replica",
      ]);
      const proof = signBackup(privateKey, next, fresh);
      admin("ALTER DATABASE deletion_replica ALLOW_CONNECTIONS false");
      assertConnectionRefused("deletion_replica");
      restartWitness(next);
      const current = () => {
        const challenge = randomBytes(32);
        return verifyReference(
          authority.publicKey,
          next,
          challenge,
          signReference(authority.privateKey, readWitness(), challenge),
        );
      };
      // Same valid bytes and key, but the previous generation is obsolete.
      verifyBackup(publicKey, published, archive, signature);
      expectRejection(archive, current());
      const bytes = verifyBackup(publicKey, current(), fresh, proof);
      parse(bytes);
      const db = "restore_after_delete";
      admin("CREATE DATABASE restore_after_delete TEMPLATE template0");
      try {
        admin("REVOKE CONNECT ON DATABASE restore_after_delete FROM PUBLIC");
        replay(db, current, bytes, next);
        checkStructure(db);
        const retained = sql(
          db,
          `SELECT generation FROM public.recovery_generation
          WHERE singleton AND NOT EXISTS (SELECT FROM public.pages WHERE id='c1350000-0000-4000-8000-000000000002')
          AND NOT EXISTS (SELECT FROM public.execution_attempts WHERE page_id='c1350000-0000-4000-8000-000000000002')
          AND NOT EXISTS (SELECT FROM public.execution_events WHERE attempt_id='c1350000-0000-4000-8000-000000000021')
          AND EXISTS (SELECT FROM public.projects p JOIN public.installations i ON i.project_id=p.id
            WHERE p.id='c1350000-0000-4000-8000-000000000001' AND i.id='c1350000-0000-4000-8000-000000000003')`,
        )
          .toString()
          .trim();
        if (
          sql(db, state).toString().trim() !== snapshot ||
          retained !== current()
        )
          throw Error();
        for (const isolated of [
          "structure_quarantine",
          "replay_quarantine",
          "reader_quarantine",
          "restore_quarantine",
        ])
          assertConnectionRefused(isolated);
        assertBlocked();
      } finally {
        admin("ALTER DATABASE restore_after_delete ALLOW_CONNECTIONS false");
      }
      assertConnectionRefused(db);
      console.log(
        "T6: após reinício, backup anterior recusado e novo restaurado sem a página excluída.",
      );
    }
    function expectBlocked(candidate, proof, expectedError) {
      let rejected = false;
      try {
        restoreOffline(candidate, proof);
      } catch (error) {
        if (error.message !== expectedError) throw error;
        rejected = true;
      }
      if (
        !rejected ||
        admin(
          "SELECT count(*) FROM pg_database WHERE datname='restore_offline'",
        )
          .toString()
          .trim() !== "0"
      )
        throw Error();
    }
    try {
      admin("ALTER DATABASE postgres ALLOW_CONNECTIONS false");
      expectBlocked(archive, signature, "Referência de recuperação inválida.");
    } finally {
      admin("ALTER DATABASE postgres ALLOW_CONNECTIONS true");
    }
    const published = generation();
    if (published !== expected) throw Error();
    const runWitness = async (role, command, longWrite = false) => {
      const { stdout } = await promisify(execFile)(
        "docker",
        [
          "exec",
          witnessId,
          "psql",
          "-XAtq",
          "-v",
          "ON_ERROR_STOP=1",
          "-U",
          role,
          "-d",
          witness,
          "-c",
          longWrite
            ? "SET statement_timeout='45s'"
            : "SET statement_timeout='10s'",
          "-c",
          command,
        ],
        { timeout: longWrite ? 50000 : 15000 },
      );
      return stdout.trim();
    };
    const activePublisher = `SELECT backend_xid FROM pg_stat_activity
            WHERE datname=current_database() AND usename='witness_publisher'
              AND state='active' AND wait_event='PgSleep' AND query LIKE 'DO $crash$%'`;
    async function crashDuringWrite(saved) {
      // Only this transaction can enter PgSleep after updating the singleton.
      const writer = runWitness(
        "witness_publisher",
        `DO $crash$
        BEGIN
          UPDATE public.trusted SET generation=gen_random_uuid()
            WHERE singleton AND generation='${saved}';
          IF NOT FOUND THEN RAISE EXCEPTION 'Base ausente'; END IF;
          PERFORM pg_sleep(60);
          RAISE EXCEPTION 'Interrupção ausente';
        END $crash$;`,
        true,
      );
      const closed = Promise.allSettled([writer]);
      let xid;
      try {
        for (let i = 0; i < 30; i++) {
          xid = await runWitness("postgres", activePublisher);
          if (xid) break;
        }
        if (!/^[1-9][0-9]*$/.test(xid)) throw Error();
        restartWitness(saved, xid);
      } finally {
        await closed;
      }
      const [result] = await closed;
      if (
        result.status !== "rejected" ||
        result.reason.killed ||
        result.reason.signal ||
        ![2, 137].includes(result.reason.code) ||
        (await runWitness(
          "postgres",
          `SELECT pg_xact_status('${xid}'::xid8)`,
        )) !== "aborted"
      )
        throw Error();
      console.log(
        "T6: queda durante escrita, transação abortada e geração preservada.",
      );
    }
    const locks = `FROM pg_locks WHERE locktype='relation'
      AND database=(SELECT oid FROM pg_database WHERE datname=current_database())
      AND relation='public.trusted'::regclass`;
    // The DO transaction releases its lock on success or statement timeout.
    const barrier = runWitness(
      "postgres",
      `DO $gate$
      BEGIN
        LOCK TABLE public.trusted IN SHARE MODE;
        LOOP
          EXIT WHEN (SELECT count(DISTINCT pid) ${locks}
            AND mode='RowExclusiveLock' AND NOT granted) = 2;
          PERFORM pg_sleep(0.025);
        END LOOP;
      END $gate$;`,
    );
    const race = async () => {
      for (let i = 0; i < 25; i++) {
        const ready = await runWitness(
          "postgres",
          `SELECT count(*) ${locks}
          AND mode='ShareLock' AND granted`,
        );
        if (ready === "1") {
          const compete = () =>
            runWitness("witness_publisher", publication(prior, published));
          return Promise.allSettled([compete(), compete()]);
        }
      }
      throw Error();
    };
    const [gate, outcome] = await Promise.allSettled([barrier, race()]);
    if (gate.status !== "fulfilled" || outcome.status !== "fulfilled")
      throw Error();
    const results = outcome.value;
    const writes = results
      .map((result) => {
        if (result.status !== "fulfilled") throw Error();
        return result.value;
      })
      .sort();
    if (
      writes[0] !== "" ||
      writes[1] !== published ||
      readWitness() !== published
    )
      throw Error();
    const stale = attemptPublication(prior, prior);
    if (stale || readWitness() !== published) throw Error();
    console.log(
      "T6: publicação concorrente única e escrita obsoleta recusada.",
    );
    try {
      admin("ALTER DATABASE postgres ALLOW_CONNECTIONS false");
      restartWitness(published);
      await crashDuringWrite(published);
      expectBlocked(oldArchive, oldSignature, "Backup local inválido.");
      rejectStructureDrift();
      rejectRepeatedProof();
      revokeReader();
      loseWitness();
      const refusedOid = admin(
        "SELECT oid FROM pg_database WHERE datname='restore_offline' AND NOT datallowconn",
      )
        .toString()
        .trim();
      if (!/^[1-9][0-9]*$/.test(refusedOid)) throw Error();
      admin("ALTER DATABASE restore_offline RENAME TO restore_quarantine");
      restoreOffline(archive, signature);
      if (
        admin(`SELECT count(*) FROM pg_database failed JOIN pg_database fresh ON failed.oid <> fresh.oid
        WHERE failed.oid=${refusedOid} AND failed.datname='restore_quarantine' AND NOT failed.datallowconn
        AND fresh.datname='restore_offline' AND fresh.datallowconn
        AND NOT EXISTS (SELECT FROM pg_stat_activity WHERE datid=failed.oid AND backend_type='client backend')`)
          .toString()
          .trim() !== "1"
      )
        throw Error();
      console.log(
        "T6: nova restauração validada com o destino recusado ainda isolado.",
      );
      assertConnectionRefused("structure_quarantine");
      assertConnectionRefused("restore_quarantine");
      assertConnectionRefused("replay_quarantine");
      assertConnectionRefused("reader_quarantine");
      console.log(
        "T6: prova da mesma geração recusada sob novo desafio e isolamento preservado.",
      );
      // Simulate deletion on a separate synthetic copy at the last release boundary.
      admin("ALTER DATABASE restore_offline RENAME TO deletion_replica");
      let changed;
      let blocked = false;
      try {
        restoreOffline(archive, signature, () => {
          openProbe();
          const next = sql(
            "deletion_replica",
            `
            DO $delete$
            DECLARE affected integer;
            BEGIN
              DELETE FROM public.pages WHERE id='c1350000-0000-4000-8000-000000000002';
              GET DIAGNOSTICS affected = ROW_COUNT;
              IF affected <> 1 THEN RAISE EXCEPTION 'Exclusão sintética inválida'; END IF;
            END $delete$;
            SELECT generation FROM public.recovery_generation WHERE singleton;
          `,
          )
            .toString()
            .trim();
          if (next === expected || next === prior) throw Error();
          signReference(authority.privateKey, next, randomBytes(32));
          // EOF closes psql with an open transaction. RETURNING alone is not a commit.
          const interrupted = sql(
            witness,
            `BEGIN;
             SELECT pg_current_xact_id();
             ${publication(published, next)};`,
            witnessId,
            "witness_publisher",
          )
            .toString()
            .trim()
            .split("\n");
          const [xid, tentative] = interrupted;
          if (
            interrupted.length !== 2 ||
            !/^[0-9]+$/.test(xid) ||
            tentative !== next
          )
            throw Error();
          const outcome = witnessSql(`
            DO $wait$
            BEGIN
              FOR step IN 1..40 LOOP
                EXIT WHEN pg_xact_status('${xid}'::xid8) IS DISTINCT FROM 'in progress';
                PERFORM pg_sleep(0.025);
              END LOOP;
            END $wait$;
            SELECT pg_xact_status('${xid}'::xid8);`)
            .toString()
            .trim();
          if (outcome !== "aborted" || readWitness() !== published)
            throw Error();
          console.log(
            "T6: publicação interrompida antes do commit revertida pelo PG17.",
          );
          // Simulate losing the application acknowledgement after SQL commit.
          attemptPublication(published, next);
          const retry = attemptPublication(published, next);
          if (retry !== "" || readWitness() !== next) throw Error();
          // An older publication arriving late must not revive a deleted page.
          if (
            attemptPublication(prior, published) !== "" ||
            readWitness() !== next
          )
            throw Error();
          console.log(
            "T6: confirmação descartada, repetição sem escrita e publicação atrasada recusada.",
          );
          changed = next;
        });
      } catch (error) {
        if (!changed || error.message !== "Referência de recuperação inválida.")
          throw error;
        blocked = true;
      }
      if (!blocked || !changed) throw Error();
      assertBlocked();
      // Fresh PG17 fixture, before transaction-id wraparound. Inspect metadata only.
      const committedRow = () =>
        witnessSql(`
        SELECT xmin FROM public.trusted WHERE singleton
        AND pg_xact_status(xmin::text::xid8)='committed'`)
          .toString()
          .trim();
      const deletionXid = committedRow();
      if (!/^[1-9][0-9]*$/.test(deletionXid) || readWitness() !== changed)
        throw Error();
      await crashDuringWrite(changed);
      if (committedRow() !== deletionXid || readWitness() !== changed)
        throw Error();
      console.log(
        "T6: transação da exclusão preservada após queda na gravação seguinte.",
      );
      recoverDeletion(changed);
      console.log(
        "T6: exclusão antes da liberação bloqueou o destino desatualizado.",
      );
      console.log(
        "T6: backup antigo autenticado recusado antes de criar o destino.",
      );
    } finally {
      admin("ALTER DATABASE postgres ALLOW_CONNECTIONS true");
    }
    console.log(
      "T6: referência anterior recusada e restauração sem origem conferida.",
    );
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
      if (db === "restore_control") sql(db, inspect);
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
  checkStructure(target);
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
  await restore(process.argv.slice(2));
  console.log(
    "T6: corrupção, truncamento, fragmento assinado e troca de geração recusados antes da restauração.",
  );
} catch {
  console.error("T6: falha na verificação ou restauração do backup sintético.");
  process.exitCode = 1;
}
