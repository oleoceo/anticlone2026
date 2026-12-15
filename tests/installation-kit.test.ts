import { randomUUID } from "node:crypto";
import { get } from "node:http";
import { Pool } from "pg";
import { expect, test } from "vitest";
import {
  getDistribution,
  setDistribution,
  type Distribution,
} from "../apps/admin/distribution.js";
import {
  getEndpointSelection,
  saveEndpointSelection,
  type EndpointSelection,
} from "../apps/admin/endpoint-selection.js";
import { lab } from "../apps/lab/index.js";

test("T4 • aliases separam as doze configurações e recusam Host adulterado", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const local = await lab(db);
    try {
      const entries = new Set<string>();
      const bundles = new Set<string>();
      for (const release of ["alias", "1.0.0", "1.1.0"] as const) {
        let kit = await local.kit(local.project, local.id);
        if (!kit) throw Error("Kit ausente");
        await setDistribution(db, local.project, local.id, {
          revision: kit.distributionRevision,
          bootstrap: release,
          legacy: release,
        });
        for (const target of ["default", "alternate"] as const) {
          kit = await local.kit(local.project, local.id);
          if (!kit) throw Error("Kit ausente");
          await saveEndpointSelection(db, local.project, local.id, {
            revision: kit.endpointRevision,
            mode: "shared",
            runtime: target,
            legacy: target,
          });
          kit = await local.kit(local.project, local.id);
          if (!kit) throw Error("Kit ausente");
          for (const part of ["bootstrap", "legacy"] as const) {
            const source = /src="([^"]+)"/.exec(kit.compact[part])?.[1];
            if (!source) throw Error("Endereço ausente");
            entries.add(source);
            const response = await fetch(source);
            expect(response.status).toBe(200);
            const loader = await response.text();
            expect(loader).toContain(JSON.stringify(kit.targets[part].url));
            const bundle = /import\('([^']+)'\)/.exec(loader)?.[1];
            if (!bundle) throw Error("Módulo ausente");
            expect(new URL(bundle).origin).toBe(new URL(source).origin);
            bundles.add(new URL(bundle, source).href);
            const delivered = await fetch(new URL(bundle, source));
            expect(delivered.status).toBe(200);
            const original = await fetch(
              local.urls[0] +
                (release === "alias"
                  ? `/${part}.js`
                  : `/assets/${part}/v${release}.js`),
            );
            expect(await delivered.text()).toBe(await original.text());
            const authorized = await fetch(bundle, {
              headers: { Origin: local.urls[0] },
            });
            expect(authorized.headers.get("access-control-allow-origin")).toBe(
              local.urls[0],
            );
            await authorized.arrayBuffer();
            const foreign = await fetch(bundle, {
              headers: { Origin: "http://127.0.0.1:1" },
            });
            expect(foreign.headers.has("access-control-allow-origin")).toBe(
              false,
            );
            await foreign.arrayBuffer();
            for (const path of [source, bundle])
              expect(
                await new Promise<number | undefined>((resolve, reject) => {
                  get(
                    new URL(path, source),
                    {
                      headers: { Host: "127.0.0.1:1" },
                    },
                    (response) => {
                      response.resume();
                      response.on("end", () => resolve(response.statusCode));
                    },
                  ).on("error", reject);
                }),
              ).toBe(404);
          }
        }
      }
      expect(entries.size).toBe(12);
      expect(bundles.size).toBe(12);
      expect(new Set([...entries, ...bundles]).size).toBe(24);
    } finally {
      await local.close();
    }
  } finally {
    await db.end();
  }
});

test("T4 • kit local respeita revisões independentes, isolamento e indisponibilidade", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    const local = await lab(db);
    const { project, id, endpoint, alternateEndpoint } = local;
    const read = () => local.kit(project, id);

    async function check(routes: Distribution, targets: EndpointSelection) {
      const kit = await read();
      expect(kit).toStrictEqual({
        projectId: project,
        installationId: id,
        distributionRevision: routes.revision,
        endpointRevision: targets.revision,
        mode: targets.mode,
        compact: { bootstrap: expect.any(String), legacy: expect.any(String) },
        releases: { bootstrap: routes.bootstrap, legacy: routes.legacy },
        targets: {
          bootstrap: {
            selection: targets.runtime,
            url:
              routes.bootstrap === "1.0.0"
                ? new URL(
                    "/v1/observations",
                    targets.runtime === "alternate"
                      ? alternateEndpoint
                      : endpoint,
                  ).href
                : targets.runtime === "alternate"
                  ? alternateEndpoint
                  : endpoint,
          },
          legacy: {
            selection: targets.legacy,
            url:
              routes.legacy === "1.0.0"
                ? new URL(
                    "/v1/observations",
                    targets.legacy === "alternate"
                      ? alternateEndpoint
                      : endpoint,
                  ).href
                : targets.legacy === "alternate"
                  ? alternateEndpoint
                  : endpoint,
          },
        },
        bootstrap: expect.any(String),
        legacy: expect.any(String),
      });
      if (!kit) throw Error("Kit indisponível");
      for (const part of ["bootstrap", "legacy"] as const) {
        const block = kit[part];
        const path =
          routes[part] === "alias"
            ? "/" + part + ".js"
            : "/assets/" + part + "/v" + routes[part] + ".js";
        const target = targets[part === "bootstrap" ? "runtime" : "legacy"];
        expect(block.trim()).toMatch(
          /^<script type="module">[\s\S]+<\/script>$/,
        );
        expect(block).toContain(path);
        expect(block).toContain(id);
        for (const origin of local.urls) expect(block).toContain(origin);
        expect(block).toContain(
          routes[part] === "1.0.0"
            ? new URL(
                "/v1/observations",
                target === "alternate" ? alternateEndpoint : endpoint,
              ).href
            : target === "alternate"
              ? alternateEndpoint
              : endpoint,
        );
        expect(block).not.toContain(
          target === "alternate" ? endpoint : alternateEndpoint,
        );
      }
    }

    try {
      const initial = await getDistribution(db, project, id);
      const shared = await getEndpointSelection(db, project, id);
      if (!initial || !shared) throw Error("Instalação indisponível");
      expect(initial).toMatchObject({ bootstrap: "alias", legacy: "alias" });
      expect(shared).toMatchObject({
        mode: "shared",
        runtime: "default",
        legacy: "default",
      });
      await check(initial, shared);

      const pinned = await setDistribution(db, project, id, {
        ...initial,
        bootstrap: "1.0.0",
        legacy: "1.1.0",
      });
      if (!pinned) throw Error("Distribuição indisponível");
      expect(pinned.revision).not.toBe(initial.revision);
      await check(pinned, shared);
      const split = await saveEndpointSelection(db, project, id, {
        ...shared,
        mode: "individual",
        runtime: "alternate",
      });
      if (!split) throw Error("Destinos indisponíveis");
      expect(split.revision).not.toBe(shared.revision);
      await check(pinned, split);

      const alternate = await saveEndpointSelection(db, project, id, {
        ...split,
        mode: "shared",
        legacy: "alternate",
      });
      if (!alternate) throw Error("Destino compartilhado indisponível");
      await check(pinned, alternate);

      // Uma única conexão mantém as alterações dentro da transação.
      await db.query("BEGIN");
      try {
        const other = randomUUID();
        const sibling = randomUUID();
        const foreign = randomUUID();
        await db.query(
          "INSERT INTO projects(id,original_origin) VALUES ($1,$2)",
          [other, local.urls[0]],
        );
        await db.query(
          "INSERT INTO installations(id,project_id) VALUES ($1,$2),($3,$4)",
          [sibling, project, foreign, other],
        );
        expect(await local.kit(other, id)).toBeNull();
        expect(await local.kit(project, sibling)).toBeNull();
        expect(await local.kit(other, foreign)).toBeNull();
        await db.query("UPDATE projects SET archived=true WHERE id=$1", [
          project,
        ]);
        expect(await read()).toBeNull();
      } finally {
        await db.query("ROLLBACK");
      }
      await check(pinned, alternate);
      // Pool.query discards the client after a SQL error. Hold the only
      // connection instead to exercise a real deadline and late completion.
      const held = await db.connect();
      try {
        await expect(read()).rejects.toThrow("Kit indisponível");
        await expect(read()).rejects.toThrow("Consulta de kit em curso");
        expect(db.waitingCount).toBe(1);
      } finally {
        held.release();
      }
      await db.query("SELECT 1");
      await check(pinned, alternate);
      await db.query("BEGIN");
      try {
        await db.query("UPDATE projects SET original_origin=$2 WHERE id=$1", [
          project,
          local.urls[1],
        ]);
        expect(await read()).toBeNull();
      } finally {
        await db.query("ROLLBACK");
      }
      const observations = await db.query(
        "SELECT 1 FROM observations WHERE installation_id=$1",
        [id],
      );
      expect(observations.rows).toEqual([]);
    } finally {
      await local.close();
    }
  } finally {
    await db.end();
  }
});
