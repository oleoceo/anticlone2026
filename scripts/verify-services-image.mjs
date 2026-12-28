import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { networkInterfaces } from "node:os";

assert.equal(process.cwd(), "/app");
assert.equal(process.getuid(), 10001);
assert.equal(process.getgid(), 10001);
assert.deepEqual(Object.keys(networkInterfaces()), ["lo"]);
const status = readFileSync("/proc/self/status", "utf8");
assert.match(status, /^CapEff:\s+0+$/m);
assert.match(status, /^NoNewPrivs:\s+1$/m);
assert.match(readFileSync("/proc/mounts", "utf8"), /^\S+ \/ \S+ ro,/m);
const files = [];
function visit(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = dir + "/" + entry.name;
    if (entry.isDirectory()) visit(path);
    else {
      assert.ok(entry.isFile());
      files.push(path);
    }
  }
}
visit(".");
for (const path of files.sort((a, b) =>
  Buffer.compare(Buffer.from(a), Buffer.from(b)),
)) {
  console.log(
    createHash("sha256").update(readFileSync(path)).digest("hex") + "  " + path,
  );
}
