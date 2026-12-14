import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  closeSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("./lab-signature.mjs", import.meta.url));

test("T6 • assinaturas do diagnóstico e do laboratório são exclusivas de cada perfil", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "diagnostic-signature-"));
  try {
    const revision = "0123456789abcdef".repeat(2) + "89abcdef";
    const bytes = Buffer.from([0x00, 0xff, 0x80, 0x0a, 0x0d, 0x00]);
    const archive = "package.bin";
    const diagnostic = "diagnostic.sig";
    const lab = "lab.sig";
    const publicKey = "public.pem";
    const privateKey = "private.pem";

    function run(status, ...args) {
      const output = join(dir, "stdout.bin");
      const fd = openSync(output, "w");
      try {
        const result = spawnSync(process.execPath, [cli, ...args], {
          cwd: dir,
          stdio: ["ignore", fd, "ignore"],
          timeout: 10000,
        });
        assert.ifError(result.error);
        assert.equal(result.status, status, args[0]);
      } finally {
        closeSync(fd);
      }
      const stdout = readFileSync(output);
      if (status === 1) assert.equal(stdout.length, 0);
      return stdout;
    }

    writeFileSync(join(dir, archive), bytes);
    run(0, "keygen", privateKey, publicKey);
    run(0, "sign-diagnostic", privateKey, revision, archive, diagnostic);
    run(0, "sign", privateKey, revision, archive, lab);

    await t.test("cada perfil libera exatamente os bytes autenticados", () => {
      assert.deepEqual(
        run(0, "verify-diagnostic", publicKey, revision, archive, diagnostic),
        bytes,
      );
      assert.deepEqual(
        run(0, "verify", publicKey, revision, archive, lab),
        bytes,
      );
    });

    await t.test("diagnóstico recusa assinatura do laboratório", () => {
      run(1, "verify-diagnostic", publicKey, revision, archive, lab);
    });

    await t.test("laboratório recusa assinatura do diagnóstico", () => {
      run(1, "verify", publicKey, revision, archive, diagnostic);
    });

    await t.test("diagnóstico recusa alteração de um bit do pacote", () => {
      const changed = Buffer.from(bytes);
      changed[0] ^= 1;
      writeFileSync(join(dir, "changed.bin"), changed);
      run(
        1,
        "verify-diagnostic",
        publicKey,
        revision,
        "changed.bin",
        diagnostic,
      );
    });

    await t.test("diagnóstico recusa assinatura corrompida", () => {
      const changed = readFileSync(join(dir, diagnostic));
      changed[0] ^= 1;
      writeFileSync(join(dir, "changed.sig"), changed);
      run(1, "verify-diagnostic", publicKey, revision, archive, "changed.sig");
    });

    await t.test("diagnóstico recusa outra revisão válida", () => {
      const other = "1" + revision.slice(1);
      run(1, "verify-diagnostic", publicKey, other, archive, diagnostic);
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
