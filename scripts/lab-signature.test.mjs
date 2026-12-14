import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  closeSync,
  openSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("./lab-signature.mjs", import.meta.url));

test("T6 • verificação do pacote local libera somente bytes autenticados", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "lab-signature-"));
  try {
    const revision = "0123456789abcdef".repeat(2) + "89abcdef";
    const bytes = Buffer.from([0x00, 0xff, 0x80, 0x0d, 0x0a, 0xc3, 0x28, 0x00]);
    const archive = join(dir, "archive.bin");
    const signature = join(dir, "archive.sig");
    const privateKey = join(dir, "private.pem");
    const publicKey = join(dir, "public.pem");
    const otherKey = join(dir, "other-public.pem");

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
      return readFileSync(output);
    }

    function reject(key, rev, file, sig) {
      const stdout = run(1, "verify", key, rev, file, sig);
      assert.equal(stdout.length, 0);
    }

    writeFileSync(archive, bytes);
    run(0, "keygen", privateKey, publicKey);
    run(0, "sign", privateKey, revision, archive, signature);

    await t.test("preserva todos os bytes binários sem texto extra", () => {
      const stdout = run(0, "verify", publicKey, revision, archive, signature);
      assert.deepEqual(stdout, bytes);
    });

    await t.test("recusa outra revisão válida e formatos inválidos", () => {
      for (const rev of [
        "1" + revision.slice(1),
        revision.toUpperCase(),
        revision.slice(1),
        "g" + revision.slice(1),
      ]) {
        reject(publicKey, rev, archive, signature);
      }
    });

    await t.test("recusa pacote do mesmo tamanho com um bit alterado", () => {
      const altered = Buffer.from(bytes);
      altered[altered.length - 1] ^= 1;
      const file = join(dir, "altered.bin");
      writeFileSync(file, altered);
      reject(publicKey, revision, file, signature);
    });

    await t.test("recusa chave pública de outro par", () => {
      run(0, "keygen", join(dir, "other-private.pem"), otherKey);
      reject(otherKey, revision, archive, signature);
    });

    await t.test(
      "recusa PEM concatenado e chave privada no verificador",
      () => {
        const combined = join(dir, "combined.pem");
        const pem = readFileSync(publicKey, "utf8");
        writeFileSync(combined, pem + pem);
        reject(combined, revision, archive, signature);
        reject(privateKey, revision, archive, signature);
      },
    );

    await t.test("recusa assinatura adulterada ou truncada", () => {
      const file = join(dir, "invalid.sig");
      const altered = readFileSync(signature);
      assert.ok(altered.length > 0);
      altered[0] ^= 1;
      writeFileSync(file, altered);
      reject(publicKey, revision, archive, file);
      writeFileSync(file, altered.subarray(1));
      reject(publicKey, revision, archive, file);
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
