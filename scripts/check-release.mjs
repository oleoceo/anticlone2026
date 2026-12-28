// Run after signature verification and extraction into a private, idle directory,
// before npm ci. The manifest checks integrity, not the identity of the signer.
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";

const entries = {
  "start:admin": "node dist/apps/admin/start.js",
  "start:ingestion": "node dist/apps/public/ingestion.js",
  "start:worker": "node dist/apps/worker/start.js",
  "start:receipts": "node dist/apps/worker/receipts.js",
};
const files = new Set([
  "BUILD",
  "package.json",
  "package-lock.json",
  ...Object.values(entries).map((command) => command.slice("node ".length)),
  "dist/web/admin.js",
  "dist/web/admin.css",
  "dist/web/index.html",
  "dist/browser/integrity.json",
  ...["bootstrap", "legacy"].flatMap((part) =>
    ["1.0.0", "1.1.0"].map((version) => `dist/browser/${part}/v${version}.js`),
  ),
  ...Array.from(
    { length: 32 },
    (_, i) => `db/${String(i + 1).padStart(3, "0")}.sql`,
  ),
]);
const directories = new Set();
for (const file of files) {
  for (let i = file.indexOf("/"); i !== -1; i = file.indexOf("/", i + 1))
    directories.add(file.slice(0, i));
}

function requireValid(condition) {
  if (!condition) throw Error();
}

function checkTree(root, parent = "") {
  for (const name of readdirSync(join(root, parent))) {
    const path = parent ? parent + "/" + name : name;
    const stat = lstatSync(join(root, path));
    if (directories.has(path)) {
      requireValid(stat.isDirectory());
      checkTree(root, path);
    } else {
      requireValid(
        (files.has(path) || path === "SHA256SUMS") &&
          stat.isFile() &&
          stat.nlink === 1 &&
          stat.size > 0,
      );
    }
  }
}

function checkRelease(args) {
  const [directory, revision] = args;
  requireValid(
    args.length === 2 && directory && /^[a-f0-9]{40}$/.test(revision),
  );
  requireValid(process.versions.node.split(".")[0] === "24");
  const root = resolve(directory);
  requireValid(realpathSync(root) === root && lstatSync(root).isDirectory());
  checkTree(root);

  // Never resolve paths supplied by SHA256SUMS. Equality also rejects duplicates,
  // missing entries, noncanonical names and extra lines.
  const expected = [...files].map((path) => {
    const digest = createHash("sha256")
      .update(readFileSync(join(root, path)))
      .digest("hex");
    return digest + "  " + path;
  });
  const manifest = readFileSync(join(root, "SHA256SUMS"), "utf8");
  requireValid(manifest.endsWith("\n"));
  const lines = manifest.slice(0, -1).split("\n");
  requireValid(lines.length === expected.length);
  lines.sort();
  expected.sort();
  requireValid(lines.every((line, i) => line === expected[i]));

  const build = readFileSync(join(root, "BUILD"), "utf8");
  const metadata =
    /^profile=services-local\nrevision=([a-f0-9]{40})\nnode=v24\.\d+\.\d+\nnpm=\d+\.\d+\.\d+\n$/.exec(
      build,
    );
  requireValid(metadata?.[1] === revision);
  const { scripts } = JSON.parse(
    readFileSync(join(root, "package.json"), "utf8"),
  );
  requireValid(Object.keys(scripts).length === Object.keys(entries).length);
  for (const [name, command] of Object.entries(entries))
    requireValid(scripts[name] === command);
}

try {
  checkRelease(process.argv.slice(2));
} catch {
  process.stderr.write("Pacote services-local inválido ou incompatível.\n");
  process.exitCode = 1;
}
