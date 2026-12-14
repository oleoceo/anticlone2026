// Executado via stdin antes de iniciar o laboratório, sem importar a aplicação.
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { networkInterfaces } from "node:os";

function check(condition) {
  if (!condition) throw new Error();
}

function verifyProcess() {
  check(process.platform === "linux" && process.cwd() === "/app");
  for (const name of [
    "DATABASE_URL",
    "POSTGRES_PASSWORD",
    "PGPASSWORD",
    "ADMIN_KEY",
  ]) {
    check(!Object.hasOwn(process.env, name));
  }
  const status = readFileSync("/proc/self/status", "utf8");
  check(/^Uid:\s+10001(?:[ \t]+10001){3}$/m.test(status));
  check(/^Gid:\s+10001(?:[ \t]+10001){3}$/m.test(status));
  check(/^CapEff:\s+0+$/m.test(status));
  check(/^NoNewPrivs:\s+1$/m.test(status));

  // /proc inclui interfaces sem endereço, ausentes em networkInterfaces().
  const devices = readFileSync("/proc/net/dev", "utf8")
    .trimEnd()
    .split("\n")
    .slice(2);
  check(devices.length === 1 && /^\s*lo:/.test(devices[0]));
  const addresses = Object.entries(networkInterfaces());
  check(addresses.length === 1 && addresses[0][0] === "lo");
  const loopback = addresses[0][1];
  check(loopback.some(({ address }) => address === "127.0.0.1"));
  check(
    loopback.every(
      ({ internal, address }) =>
        internal && (address === "127.0.0.1" || address === "::1"),
    ),
  );
}

const diagnostic = process.argv[2] === "diagnostic";

function verifyMounts() {
  const mounts = readFileSync("/proc/self/mountinfo", "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => {
      const [fields, fs] = line.split(" - ");
      const [, , , , path, options] = fields.split(" ");
      return { path, flags: options.split(","), type: fs.split(" ")[0] };
    });
  const roots = mounts.filter((m) => m.path === "/");
  check(roots.length === 1 && roots[0].flags.includes("ro"));
  const local = mounts.filter((m) => m.path === "/app/.local");
  if (diagnostic) check(local.length === 0);
  else
    check(
      local.length === 1 &&
        local[0].type === "tmpfs" &&
        local[0].flags.includes("rw"),
    );
  for (const mount of mounts) {
    if (mount.path === "/app" || mount.path.startsWith("/app/")) {
      check(mount === local[0] || mount.flags.includes("ro"));
    }
  }
}

function readArtifact(path) {
  const text = readFileSync(path, "utf8");
  check(
    !/-----BEGIN [A-Z ]*PRIVATE KEY-----|postgres(?:ql)?:\/\/[^\s/@]+:[^\s/@]+@/i.test(
      text,
    ),
  );
  return text;
}

function verifyPackages(expected) {
  const remaining = new Map(Object.entries(expected));
  check(
    remaining.has("node_modules/fastify") && remaining.has("node_modules/pg"),
  );
  function inspect(dir, scoped = false) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      check(entry.isDirectory());
      const path = dir + "/" + entry.name;
      if (!scoped && entry.name.startsWith("@")) {
        inspect(path, true);
        continue;
      }
      check(remaining.has(path));
      const file = path + "/package.json";
      check(lstatSync(file).isFile());
      const pkg = JSON.parse(readFileSync(file, "utf8"));
      check(
        pkg.name === path.split("node_modules/").at(-1) &&
          pkg.version === remaining.get(path),
      );
      remaining.delete(path);
      const child = path + "/node_modules";
      const nested = lstatSync(child, { throwIfNoEntry: false });
      if (nested) {
        check(nested.isDirectory());
        inspect(child);
      }
    }
  }
  for (const entry of readdirSync("node_modules", {
    recursive: true,
    withFileTypes: true,
  }))
    check(entry.isFile() || entry.isDirectory());
  inspect("node_modules");
  check(remaining.size === 0);
  console.log(
    "T6: dependências do diagnóstico conferidas:",
    Object.keys(expected).length,
  );
}

function verifyFiles() {
  const expected = new Map([
    ["dist", "directory"],
    ["node_modules", "directory"],
    [".local", "directory"],
    ["BUILD", "file"],
    ["package.json", "file"],
  ]);
  if (diagnostic) expected.delete(".local");
  const entries = readdirSync(".", { withFileTypes: true });
  check(entries.length === expected.size);
  for (const entry of entries) {
    const kind = expected.get(entry.name);
    check(
      kind === "directory"
        ? entry.isDirectory()
        : kind === "file" && entry.isFile(),
    );
  }
  if (!diagnostic) check(readdirSync(".local").length === 0);
  check(/^profile=lab$/m.test(readArtifact("BUILD")));
  const manifest = JSON.parse(readArtifact("package.json"));
  if (diagnostic) {
    check(manifest.private === true && manifest.type === "module");
    check(!manifest.devDependencies && !manifest.scripts);
    check(Object.keys(manifest.dependencies).sort().join(",") === "fastify,pg");
    verifyPackages(JSON.parse(process.argv[3]));
  } else {
    const development = Object.keys(manifest.devDependencies);
    check(development.length > 0);
    for (const name of development) {
      check(!lstatSync("node_modules/" + name, { throwIfNoEntry: false }));
    }
  }
  // A lista de artefatos se aplica ao build, sem excluir tipos das dependências de produção.
  for (const file of readdirSync("dist", { recursive: true })) {
    const entry = lstatSync("dist/" + file);
    if (entry.isDirectory()) continue;
    check(entry.isFile() && entry.size > 0);
    check(
      /^(?:apps|packages)\/[a-z0-9-]+\/[a-z0-9-]+\.js$/.test(file) ||
        /^browser\/(?:bootstrap|legacy)\/v1\.[01]\.0\.js$/.test(file) ||
        [
          "browser/integrity.json",
          "web/admin.js",
          "web/admin.css",
          "web/index.html",
        ].includes(file),
    );
    readArtifact("dist/" + file);
  }
  if (diagnostic) {
    const files = readdirSync("dist", { recursive: true }).sort();
    check(
      JSON.stringify(files) ===
        JSON.stringify(["apps", "apps/public", "apps/public/diagnostic.js"]),
    );
    check(lstatSync("dist/apps/public/diagnostic.js").isFile());
  } else {
    check(process.argv[2] === undefined);
    check(lstatSync("dist/apps/lab/start.js").isFile());
  }
}

try {
  verifyProcess();
  verifyMounts();
  verifyFiles();
  console.log("Imagem local verificada.");
} catch {
  console.error("Falha na verificação de isolamento ou conteúdo da imagem.");
  process.exitCode = 1;
}
