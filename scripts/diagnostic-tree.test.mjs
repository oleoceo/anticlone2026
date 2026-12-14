import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  symlinkSync,
  renameSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { treeDigest } from "./diagnostic-tree.mjs";

test("T6 • detecta mudança binária, nome e link interno sem depender de versão", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "ac-tree-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const pkg = join(dir, "node_modules", "example");
  mkdirSync(pkg, { recursive: true });
  const file = join(pkg, "main.js");
  writeFileSync(file, Buffer.from([0, 255]));
  const initial = treeDigest(dir);
  writeFileSync(file, Buffer.from([0, 254]));
  assert.notEqual(treeDigest(dir), initial);
  writeFileSync(file, Buffer.from([0, 255]));
  assert.equal(treeDigest(dir), initial);
  renameSync(file, join(pkg, "other.js"));
  assert.notEqual(treeDigest(dir), initial);
  symlinkSync("other.js", file);
  assert.throws(() => treeDigest(dir), /Entrada inválida/);
});
