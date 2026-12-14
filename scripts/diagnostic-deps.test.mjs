import assert from "node:assert/strict";
import { test } from "node:test";
import { expectedPackages } from "./diagnostic-deps.mjs";

const roots = {
  "node_modules/fastify": "5.0.0",
  "node_modules/pg": "8.0.0",
};

function fixture() {
  return {
    lockfileVersion: 3,
    packages: {
      "": { dependencies: { fastify: "^5", pg: "^8", extra: "^1" } },
      "node_modules/fastify": { version: "5.0.0" },
      "node_modules/pg": { version: "8.0.0" },
      "node_modules/extra": {
        version: "1.0.0",
        dependencies: { unused: "^1" },
      },
      "node_modules/unused": { version: "1.0.0" },
    },
  };
}

function check(lock, expected) {
  const result = expectedPackages(lock);
  assert.deepEqual(Object.fromEntries(Object.entries(result)), {
    ...roots,
    ...expected,
  });
}

test("T6 • ignora raízes extras e seus descendentes", () => {
  check(fixture(), {});
});

test("T6 • resolve a versão mais próxima e sobe pelos ancestrais de pacotes com escopo", () => {
  const lock = fixture();
  const p = lock.packages;
  p["node_modules/fastify"].dependencies = { "@lab/plugin": "^1" };
  p["node_modules/pg"].dependencies = { shared: "^2" };
  const plugin = "node_modules/fastify/node_modules/@lab/plugin";
  p[plugin] = {
    version: "1.1.0",
    dependencies: { shared: "*", "@lab/util": "^3" },
  };
  p["node_modules/fastify/node_modules/shared"] = { version: "1.2.0" };
  p["node_modules/shared"] = { version: "2.1.0" };
  p["node_modules/@lab/util"] = { version: "3.0.0" };
  p["node_modules/@lab/plugin"] = { version: "1.0.0" };
  check(lock, {
    [plugin]: "1.1.0",
    "node_modules/fastify/node_modules/shared": "1.2.0",
    "node_modules/shared": "2.1.0",
    "node_modules/@lab/util": "3.0.0",
  });
});

test("T6 • encerra ciclos e inclui o pacote compartilhado uma vez", () => {
  const lock = fixture();
  const p = lock.packages;
  p["node_modules/fastify"].dependencies = { a: "1" };
  p["node_modules/pg"].dependencies = { b: "1" };
  p["node_modules/a"] = { version: "1.0.0", dependencies: { b: "1" } };
  p["node_modules/b"] = { version: "1.0.0", dependencies: { a: "1" } };
  check(lock, { "node_modules/a": "1.0.0", "node_modules/b": "1.0.0" });
});

test("T6 • inclui peer obrigatório e suas dependências, aceita opcionais ausentes", () => {
  const lock = fixture();
  const p = lock.packages;
  p["node_modules/pg"].peerDependencies = { driver: "^1", native: "^2" };
  p["node_modules/pg"].peerDependenciesMeta = { native: { optional: true } };
  p["node_modules/fastify"].optionalDependencies = { accelerator: "^3" };
  p["node_modules/driver"] = {
    version: "1.0.0",
    dependencies: { codec: "^4" },
  };
  p["node_modules/codec"] = { version: "4.0.0" };
  check(lock, {
    "node_modules/driver": "1.0.0",
    "node_modules/codec": "4.0.0",
  });
});

for (const field of ["dependencies", "peerDependencies"]) {
  test("T6 • rejeita dependência obrigatória ausente em " + field, () => {
    const lock = fixture();
    lock.packages["node_modules/pg"][field] = { missing: "^1" };
    assert.throws(() => expectedPackages(lock));
  });
}

for (const flag of ["dev", "link"]) {
  test("T6 • rejeita pacote transitivo marcado como " + flag, () => {
    const lock = fixture();
    const p = lock.packages;
    p["node_modules/fastify"].dependencies = { adapter: "^1" };
    p["node_modules/adapter"] = {
      version: "1.0.0",
      dependencies: { helper: "^1" },
    };
    p["node_modules/helper"] = { version: "1.0.0", [flag]: true };
    assert.throws(() => expectedPackages(lock));
  });
}

test("T6 • rejeita nomes inválidos mesmo com entrada correspondente no lock", () => {
  for (const name of [
    "../extra",
    "@lab",
    "@lab/util/extra",
    "bad/name",
    "bad\\name",
  ]) {
    const lock = fixture();
    lock.packages["node_modules/pg"].dependencies = { [name]: "^1" };
    lock.packages["node_modules/" + name] = { version: "1.0.0" };
    assert.throws(() => expectedPackages(lock), name);
  }
});
