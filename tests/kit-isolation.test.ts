import { closeResources } from "./close-resources.js";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { setDistribution } from "../apps/admin/distribution.js";
import { saveEndpointSelection } from "../apps/admin/endpoint-selection.js";
import { lab } from "../apps/lab/index.js";

type Lab = Awaited<ReturnType<typeof lab>>;

async function ownKit(local: Lab) {
  const kit = await local.kit(local.project, local.id);
  if (!kit) throw Error("Kit da instalação ativa indisponível");
  expect(kit.projectId).toBe(local.project);
  expect(kit.installationId).toBe(local.id);
  return kit;
}

async function checkIsolation(local: Lab, other: Lab) {
  expect(await local.kit(local.project, other.id)).toBeNull();
  expect(await local.kit(other.project, local.id)).toBeNull();
  expect(await local.kit(other.project, other.id)).toBeNull();
  const kit = await ownKit(local);
  for (const block of Object.values(kit.compact)) {
    const source = /src="([^"]+)"/.exec(block)?.[1];
    if (!source) throw Error("Endereço do script ausente");
    const own = await fetch(source);
    expect(own.status).toBe(200);
    const loader = await own.text();
    const bundle = /import\('([^']+)'\)/.exec(loader)?.[1];
    if (!bundle) throw Error("Endereço do módulo ausente");
    expect((await fetch(new URL(bundle, source))).status).toBe(200);
    expect(loader).not.toMatch(/\/(?:bootstrap|legacy|monitoramento)/);
    for (const path of [source, bundle]) {
      expect(
        (await fetch(new URL(new URL(path, source).pathname, other.endpoint)))
          .status,
      ).toBe(404);
      expect(
        (await fetch(new URL(path, source).href + "?extra=1")).status,
      ).toBe(404);
    }
  }
  for (const block of [kit.bootstrap, kit.legacy]) {
    expect(block).toContain(local.id);
    for (const origin of local.urls) expect(block).toContain(origin);
    for (const foreign of [
      other.id,
      ...other.urls,
      other.endpoint,
      other.alternateEndpoint,
    ])
      expect(block).not.toContain(foreign);
  }
  return kit;
}

test("T4 • dois laboratórios isolam kits, configurações e arquivo em leituras paralelas", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const active: Lab[] = [];
  try {
    const a = await lab(db);
    active.push(a);
    const b = await lab(db);
    active.push(b);
    const [initialA, initialB] = await Promise.all([ownKit(a), ownKit(b)]);
    const routes = await setDistribution(db, a.project, a.id, {
      revision: initialA.distributionRevision,
      bootstrap: "1.0.0",
      legacy: "1.1.0",
    });
    const targets = await saveEndpointSelection(db, a.project, a.id, {
      revision: initialA.endpointRevision,
      mode: "individual",
      runtime: "alternate",
      legacy: "default",
    });
    if (!routes || !targets) throw Error("Configuração de A indisponível");

    const [kitA, kitB] = await Promise.all([
      checkIsolation(a, b),
      checkIsolation(b, a),
    ]);
    expect(kitA).toMatchObject({
      distributionRevision: routes.revision,
      endpointRevision: targets.revision,
      mode: "individual",
    });
    expect(kitA.bootstrap).toContain("/assets/bootstrap/v1.0.0.js");
    expect(kitA.bootstrap).toContain(
      new URL("/v1/observations", a.alternateEndpoint).href,
    );
    expect(kitA.bootstrap).not.toContain(a.endpoint);
    expect(kitA.legacy).toContain("/assets/legacy/v1.1.0.js");
    expect(kitA.legacy).toContain(a.endpoint);
    expect(kitA.legacy).not.toContain(a.alternateEndpoint);
    expect(kitB).toStrictEqual(initialB);
    expect(kitB.mode).toBe("shared");
    for (const part of ["bootstrap", "legacy"] as const) {
      expect(kitB[part]).toContain("/" + part + ".js");
      expect(kitB[part]).toContain(b.endpoint);
      expect(kitB[part]).not.toContain(b.alternateEndpoint);
    }

    await db.query("UPDATE projects SET archived=true WHERE id=$1", [
      a.project,
    ]);
    const [archived, remaining] = await Promise.all([
      a.kit(a.project, a.id),
      ownKit(b),
    ]);
    expect(archived).toBeNull();
    expect(remaining).toStrictEqual(initialB);
  } finally {
    await closeResources([
      ...active.reverse().map((local) => () => local.close()),
      () => db.end(),
    ]);
  }
});
