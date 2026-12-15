import { randomUUID } from "node:crypto";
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
            url: targets.runtime === "alternate" ? alternateEndpoint : endpoint,
          },
          legacy: {
            selection: targets.legacy,
            url: targets.legacy === "alternate" ? alternateEndpoint : endpoint,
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
          target === "alternate" ? alternateEndpoint : endpoint,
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
