import { incidentDetails } from "../apps/admin/incidents.js";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { processOne } from "../apps/worker/index.js";

test("T3 • evidência preserva a página do projeto na primeira verificação até o expurgo", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const project = randomUUID();
  const other = randomUUID();
  const installation = randomUUID();
  const origin = "http://127.0.0.1:4101";
  const sales = randomUUID();
  const foreign = randomUUID();
  const root = randomUUID();

  async function observe(
    pagePath?: string,
    artifactVersion = "1.1.0",
    reported = origin,
  ) {
    const event = randomUUID();
    await db.query(
      `INSERT INTO observations (installation_id, source, event_id, payload)
       VALUES ($1, 'runtime', $2, $3)`,
      [
        installation,
        event,
        {
          installationId: installation,
          source: "runtime",
          schemaVersion: 1,
          eventId: event,
          context: "http",
          origin: reported,
          artifactVersion,
          pagePath,
        },
      ],
    );
    expect(await processOne(db, installation, origin)).toBe(true);
    return event;
  }

  async function snapshot(event: string) {
    const { rows } = await db.query(
      `SELECT page_checked_at::text AS checked, page_id, page_served, page_archived
       FROM incident_evidence WHERE installation_id=$1 AND event_id=$2`,
      [installation, event],
    );
    return rows[0];
  }

  async function replay(event: string) {
    await db.query(
      "UPDATE jobs SET status='pending' WHERE installation_id=$1 AND event_id=$2",
      [installation, event],
    );
    expect(await processOne(db, installation, origin)).toBe(true);
  }

  try {
    await db.query(
      `INSERT INTO projects (id, original_origin)
       VALUES ($1, 'http://127.0.0.1:4100'), ($2, 'http://127.0.0.1:4102')`,
      [project, other],
    );
    await db.query(
      "INSERT INTO installations (id, project_id) VALUES ($1,$2)",
      [installation, project],
    );
    await db.query(
      `INSERT INTO pages (id, project_id, path)
       VALUES ($1,$2,'/vendas'), ($3,$4,'/')`,
      [foreign, other, root, project],
    );

    const empty = {
      checked: null,
      page_id: null,
      page_served: null,
      page_archived: null,
    };
    expect(await snapshot(await observe())).toEqual(empty);
    expect(await snapshot(await observe("/", "1.0.0"))).toEqual(empty);
    expect(await snapshot(await observe("/vendas/"))).toEqual(empty);
    const unverified = await observe("/", "1.1.0", "http://127.0.0.1:4100");
    expect(await snapshot(unverified)).toBeUndefined();

    const missing = await observe("/vendas");
    const before = await snapshot(missing);
    expect(before).toEqual({ ...empty, checked: expect.any(String) });
    await expect(
      db.query(
        `UPDATE incident_evidence SET page_id=$1, page_served=false, page_archived=false
         WHERE installation_id=$2 AND event_id=$3`,
        [foreign, installation, missing],
      ),
    ).rejects.toMatchObject({ code: "23503" });
    await expect(
      db.query(
        "UPDATE incident_evidence SET page_served=false WHERE installation_id=$1 AND event_id=$2",
        [installation, missing],
      ),
    ).rejects.toMatchObject({ code: "23514" });

    await db.query(
      "INSERT INTO pages (id, project_id, path) VALUES ($1,$2,'/vendas')",
      [sales, project],
    );
    await replay(missing);
    expect(await snapshot(missing)).toEqual(before);
    const manual = await observe("/vendas");
    const initial = await snapshot(manual);
    expect(initial).toEqual({
      checked: expect.any(String),
      page_id: sales,
      page_served: false,
      page_archived: false,
    });
    expect(await snapshot(await observe("/"))).toEqual({
      ...initial,
      checked: expect.any(String),
      page_id: root,
    });
    await expect(
      db.query(
        "UPDATE incident_evidence SET page_checked_at=NULL WHERE installation_id=$1 AND event_id=$2",
        [installation, manual],
      ),
    ).rejects.toMatchObject({ code: "23514" });

    await db.query(
      "UPDATE pages SET first_served_at=now(), last_served_at=now() WHERE id=$1",
      [sales],
    );
    const served = await observe("/vendas");
    const published = await snapshot(served);
    expect(published).toEqual({
      ...initial,
      checked: expect.any(String),
      page_served: true,
    });
    const concurrent = await db.connect();
    try {
      await concurrent.query("BEGIN");
      await concurrent.query("UPDATE pages SET archived=true WHERE id=$1", [
        sales,
      ]);
      const during = await observe("/vendas");
      await concurrent.query("COMMIT");
      expect(await snapshot(during)).toEqual({
        ...published,
        checked: expect.any(String),
      });
    } finally {
      await concurrent.query("ROLLBACK");
      concurrent.release();
    }
    const archived = await observe("/vendas");
    expect(await snapshot(archived)).toEqual({
      ...published,
      checked: expect.any(String),
      page_archived: true,
    });
    const incident = (
      await db.query("SELECT id FROM incidents WHERE project_id=$1", [project])
    ).rows[0].id;
    const details = await incidentDetails(db, project, incident);
    expect(details?.evidence).toContainEqual(
      expect.objectContaining({
        pagePath: "/vendas",
        catalogPage: { id: sales, served: true, archived: true },
        atProcessing: {
          checkedAt: expect.stringMatching(/Z$/),
          page: { id: sales, served: false, archived: false },
        },
      }),
    );
    await replay(manual);
    expect(await snapshot(manual)).toEqual(initial);
    expect(await snapshot(served)).toEqual(published);

    await db.query(
      "DELETE FROM observations WHERE installation_id=$1 AND event_id=$2",
      [installation, served],
    );
    expect(await snapshot(served)).toBeUndefined();
    expect(await snapshot(manual)).toEqual(initial);
  } finally {
    await db.end();
  }
});
