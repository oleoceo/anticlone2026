// Shared by the build host and the isolated Node process over stdin.
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import { join } from "node:path";

export function treeDigest(root) {
  const digest = createHash("sha256");
  function walk(relative) {
    const dir = join(root, relative);
    for (const name of fs.readdirSync(dir).sort()) {
      const path = join(relative, name);
      const entry = join(root, path);
      const stat = fs.lstatSync(entry);
      if (stat.isDirectory()) {
        digest.update("D\0" + path + "\0");
        walk(path);
      } else if (stat.isFile()) {
        digest.update("F\0" + path + "\0");
        digest.update(
          createHash("sha256").update(fs.readFileSync(entry)).digest(),
        );
      } else throw Error("Entrada inválida no diagnóstico.");
    }
  }
  walk("");
  return digest.digest("hex");
}
