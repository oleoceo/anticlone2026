import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("./check-release.mjs", import.meta.url));
const revision = "abcdef0123".repeat(4);
const build = `profile=services-local\nrevision=${revision}\nnode=v24.24.0\nnpm=11.0.0\n`;
const scripts = {
  "start:admin": "node dist/apps/admin/start.js",
  "start:worker": "node dist/apps/worker/start.js",
  "start:receipts": "node dist/apps/worker/receipts.js",
  "start:ingestion": "node dist/apps/public/ingestion.js",
};

function fixture(t) {
  const temp = mkdtempSync(join(tmpdir(), "release-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const root = join(temp, "services");
  const file = (path) => join(root, path);
  const paths = new Set();
  function put(path, data = path) {
    mkdirSync(dirname(file(path)), { recursive: true });
    writeFileSync(file(path), data);
    paths.add(path);
  }
  put("BUILD", build);
  put("package.json", JSON.stringify({ scripts }));
  put("package-lock.json", "{}");
  for (const command of Object.values(scripts)) put(command.split(" ")[1]);
  for (const asset of ["index.html", "admin.js", "admin.css"])
    put("dist/web/" + asset);
  const browser = {};
  for (const part of ["bootstrap", "legacy"]) {
    browser[part] = {};
    for (const version of ["1.0.0", "1.1.0"]) {
      const path = `dist/browser/${part}/v${version}.js`;
      put(path);
      browser[part][version] = createHash("sha256").update(path).digest("hex");
    }
  }
  put("dist/browser/integrity.json", JSON.stringify(browser, null, 2) + "\n");
  for (let i = 1; i <= 32; i++)
    put("db/" + String(i).padStart(3, "0") + ".sql");
  function manifest() {
    const lines = [...paths].sort().map(
      (path) =>
        createHash("sha256")
          .update(readFileSync(file(path)))
          .digest("hex") +
        "  " +
        path +
        "\n",
    );
    writeFileSync(file("SHA256SUMS"), lines.join(""));
    return lines;
  }
  const lines = manifest();
  function run(status, ...args) {
    const result = spawnSync(process.execPath, [cli, ...args], {
      encoding: "utf8",
    });
    assert.equal(result.status, status, result.stderr);
    assert.equal(result.stdout, "");
    assert.equal(
      result.stderr,
      status === 0 ? "" : "Pacote services-local inválido ou incompatível.\n",
    );
  }
  return {
    root,
    file,
    put,
    paths,
    manifest,
    lines,
    run,
    reject: () => run(1, root, revision),
  };
}

test("CLI aceita o pacote extraído antes de npm ci e exige diretório e SHA40", (t) => {
  const { root, run } = fixture(t);
  run(0, root, revision);
  run(1);
  run(1, root);
  run(1, root, revision, "extra");
  run(1, root, revision.slice(1));
  run(1, root, "0".repeat(40));
  run(1, root, "z".repeat(40));
});

test("recusa perfil, revisão, Node e metadados duplicados mesmo com hashes atualizados", (t) => {
  const { put, manifest, reject } = fixture(t);
  for (const invalid of [
    build.replace("services-local", "lab"),
    build.replace(revision, "0".repeat(40)),
    build.replace("v24.", "v22."),
    build + "profile=services-local\n",
    build + "node=v24.24.0\n",
  ]) {
    put("BUILD", invalid);
    manifest();
    reject();
  }
});

test("exige correspondência integral de nomes e bytes sem interpretar caminhos externos", (t) => {
  const { file, lines, put, reject } = fixture(t);
  const [first, ...rest] = lines;
  for (const invalid of [
    rest.join(""),
    first + lines.join(""),
    first + first + rest.slice(1).join(""),
    ...[
      "../BUILD",
      "/BUILD",
      "./BUILD",
      "db/../BUILD",
      "db\\BUILD",
      "SHA256SUMS",
    ].map((path) => first.replace("BUILD", path) + rest.join("")),
  ]) {
    writeFileSync(file("SHA256SUMS"), invalid);
    reject();
  }
  writeFileSync(file("SHA256SUMS"), lines.join(""));
  put("package-lock.json", "alterado");
  reject();
});

test("exige as quatro entradas e as 32 migrações mesmo se o manifesto as omitir", (t) => {
  const { file, put, paths, manifest, reject } = fixture(t);
  for (const path of [
    "db/001.sql",
    "db/017.sql",
    "db/032.sql",
    ...Object.values(scripts).map((command) => command.split(" ")[1]),
  ]) {
    unlinkSync(file(path));
    paths.delete(path);
    manifest();
    reject();
    put(path);
  }
  put("dist/apps/admin/start.js", "");
  manifest();
  reject();
});

test("confere cada módulo contra integrity.json mesmo após recalcular SHA256SUMS", (t) => {
  const { put, manifest, reject } = fixture(t);
  for (const part of ["bootstrap", "legacy"]) {
    for (const version of ["1.0.0", "1.1.0"]) {
      const path = `dist/browser/${part}/v${version}.js`;
      put(path, "módulo divergente");
      manifest();
      reject();
      put(path);
    }
  }
});

test("recusa nomes, versões, hashes e chaves duplicadas no manifesto do navegador", (t) => {
  const { file, put, manifest, reject } = fixture(t);
  const path = "dist/browser/integrity.json";
  const json = readFileSync(file(path), "utf8");
  const { bootstrap, legacy } = JSON.parse(json);
  for (const invalid of [
    { bootstrap },
    { bootstrap, legacy, extra: bootstrap },
    { bootstrap, legacy: { "1.1.0": legacy["1.1.0"] } },
    { bootstrap, legacy: { ...legacy, "1.2.0": legacy["1.1.0"] } },
    { bootstrap: legacy, legacy: bootstrap },
    { bootstrap: { ...bootstrap, "1.0.0": bootstrap["1.1.0"] }, legacy },
  ]) {
    put(path, JSON.stringify(invalid, null, 2) + "\n");
    manifest();
    reject();
  }
  put(path, json.replace("{", '{"legacy":null,'));
  manifest();
  reject();
});

test("recusa comandos divergentes e extras no package.json", (t) => {
  const { put, manifest, reject } = fixture(t);
  for (const change of [
    { "start:worker": scripts["start:admin"] },
    { postinstall: "unexpected" },
  ]) {
    put("package.json", JSON.stringify({ scripts: { ...scripts, ...change } }));
    manifest();
    reject();
  }
});

for (const extra of [
  "node_modules",
  ".env",
  "dist/apps/lab/start.js",
  "db/033.sql",
  "dist/web/extra.js",
]) {
  test("recusa extra inclusive declarado em SHA256SUMS: " + extra, (t) => {
    const { file, put, manifest, reject } = fixture(t);
    if (extra === "node_modules") mkdirSync(file(extra));
    else put(extra);
    reject();
    manifest();
    reject();
  });
}

test("recusa raiz simbólica e links em subdiretórios, arquivos e manifesto com os mesmos bytes", (t) => {
  const { root, file, run, reject } = fixture(t);
  const alias = join(dirname(root), "alias");
  symlinkSync(root, alias);
  run(1, alias, revision);
  for (const path of ["dist/apps", "db/032.sql", "SHA256SUMS"]) {
    const outside = join(dirname(root), "outside");
    renameSync(file(path), outside);
    symlinkSync(outside, file(path));
    reject();
    unlinkSync(file(path));
    renameSync(outside, file(path));
  }
  linkSync(file("BUILD"), join(dirname(root), "hardlink"));
  reject();
});
