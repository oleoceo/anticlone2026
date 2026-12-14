import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { deletePage } from "../apps/admin/delete-page.js";
import { setPageArchived } from "../apps/admin/pages.js";
import { ProjectConflictError } from "../apps/admin/projects.js";

test("T4 • confirmação identifica a página e exige revisão válida", async () => {
  const db = new Pool();
  await db.end();
  const project = randomUUID();
  const page = randomUUID();
  const lab = randomUUID();
  const revision = randomUUID();
  const valid = { revision, confirmId: page };
  for (const input of [
    null,
    [],
    {},
    { revision },
    { confirmId: page },
    { ...valid, confirmId: project },
    { ...valid, confirmId: [page] },
    { ...valid, revision: "inválida" },
    { ...valid, revision: [revision] },
    { ...valid, path: "/" },
    Object.create(valid),
  ]) {
    await expect(deletePage(db, project, page, input, lab)).rejects.toThrow(
      TypeError,
    );
  }
});

async function seed(db: Pool, shared: boolean) {
  const project = randomUUID();
  const installation = randomUUID();
  const root = randomUUID();
  const sibling = randomUUID();
  const revision = randomUUID();
  const incident = randomUUID();
  const otherIncident = shared ? incident : randomUUID();
  const event = randomUUID();
  const sales = randomUUID();
  const unlinked = randomUUID();
  const noPath = randomUUID();
  await db.query(
    `INSERT INTO projects(id,name,original_origin,archived)
     VALUES ($1,'Páginas T4','http://127.0.0.1:5100',false)`,
    [project],
  );
  await db.query("INSERT INTO installations(id,project_id) VALUES ($1,$2)", [
    installation,
    project,
  ]);
  await db.query(
    `INSERT INTO pages(id,project_id,path,revision)
     VALUES ($1,$3,'/',$4),($2,$3,'/vendas',gen_random_uuid())`,
    [root, sibling, project, revision],
  );
  await db.query(
    `INSERT INTO page_pause_history(project_id,page_id,revision,paused)
     SELECT project_id,id,revision,false FROM pages WHERE project_id=$1`,
    [project],
  );
  // A raiz é prefixo da irmã. Uma observação da raiz não gerou evidência.
  for (const [source, eventId, pagePath] of [
    ["runtime", event, "/"],
    ["legacy", sales, "/vendas"],
    ["legacy", unlinked, "/"],
    ["runtime", noPath, undefined],
  ] as const) {
    await db.query(
      `INSERT INTO observations(installation_id,source,event_id,payload) VALUES ($1,$2,$3,$4)`,
      [
        installation,
        source,
        eventId,
        {
          schemaVersion: 1,
          installationId: installation,
          source,
          eventId,
          context: "http",
          artifactVersion: "1.1.0",
          origin: "http://127.0.0.1:5101",
          pagePath,
        },
      ],
    );
  }
  await db.query(
    "INSERT INTO incidents(id,project_id,hostname) VALUES ($1,$2,'copia.test')",
    [incident, project],
  );
  if (!shared)
    await db.query(
      "INSERT INTO incidents(id,project_id,hostname) VALUES ($1,$2,'irma.test')",
      [otherIncident, project],
    );
  await db.query(
    `INSERT INTO incident_evidence(project_id,incident_id,installation_id,source,event_id,
       page_checked_at,page_id,page_served,page_archived) VALUES
     ($1,$2,$3,'runtime',$4,now(),$5,true,false),
     ($1,$6,$3,'legacy',$7,now(),$8,true,false)`,
    [
      project,
      incident,
      installation,
      event,
      root,
      otherIncident,
      sales,
      sibling,
    ],
  );
  await db.query(
    `INSERT INTO outbox(incident_id,installation_id,type)
     SELECT id,$2,'initial' FROM incidents WHERE project_id=$1`,
    [project, installation],
  );
  return { project, installation, root, revision, incident, event, unlinked };
}

async function snapshot(db: Pool, fixture: Awaited<ReturnType<typeof seed>>) {
  const { project, installation } = fixture;
  async function rows<T>(sql: string, id: string) {
    return (
      await db.query<{ data: T }>(
        `SELECT to_jsonb(t) AS data FROM public.${sql} ORDER BY data`,
        [id],
      )
    ).rows.map((row) => row.data);
  }
  return {
    pauses: await rows<{ page_id: string }>(
      "page_pause_history t WHERE project_id=$1",
      project,
    ),
    projects: await rows("projects t WHERE id=$1", project),
    installations: await rows("installations t WHERE project_id=$1", project),
    pages: await rows<{ id: string }>("pages t WHERE project_id=$1", project),
    observations: await rows<{ event_id: string }>(
      "observations t WHERE installation_id=$1",
      installation,
    ),
    jobs: await rows<{ event_id: string }>(
      "jobs t WHERE installation_id=$1",
      installation,
    ),
    evidence: await rows<{ incident_id: string }>(
      "incident_evidence t WHERE project_id=$1",
      project,
    ),
    incidents: await rows<{ id: string }>(
      "incidents t WHERE project_id=$1",
      project,
    ),
    alerts: await rows<{ incident_id: string }>(
      "outbox t WHERE installation_id=$1",
      installation,
    ),
  };
}

test.each([false, true])(
  "T4 • exclusão da raiz e isolamento por projeto com incidente compartilhado = %s",
  async (shared) => {
    if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
    const db = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const a = await seed(db, shared);
      const b = await seed(db, false);
      const lab = randomUUID();
      const read = () => Promise.all([snapshot(db, a), snapshot(db, b)]);
      const remove = (revision: string) =>
        deletePage(db, a.project, a.root, { revision, confirmId: a.root }, lab);
      const active = await read();
      await expect(remove(a.revision)).rejects.toThrow(ProjectConflictError);
      expect(await read()).toStrictEqual(active);
      const archived = await setPageArchived(db, a.project, a.root, {
        revision: a.revision,
        archived: true,
      });
      if (!archived) throw Error("Página indisponível");
      expect(archived.revision).not.toBe(a.revision);
      const before = await read();
      const input = { revision: archived.revision, confirmId: a.root };
      expect(await deletePage(db, b.project, a.root, input, lab)).toBeNull();
      await expect(remove(a.revision)).rejects.toThrow(ProjectConflictError);
      expect(await read()).toStrictEqual(before);
      if (shared) {
        await expect(remove(archived.revision)).rejects.toThrow(
          ProjectConflictError,
        );
        expect(await read()).toStrictEqual(before);
        return;
      }
      await expect(
        deletePage(db, a.project, a.root, input, a.installation),
      ).rejects.toThrow(ProjectConflictError);
      const lock = await db.connect();
      try {
        await lock.query("BEGIN");
        await lock.query(
          "SELECT event_id FROM incident_evidence WHERE project_id=$1 AND page_id=$2 FOR UPDATE",
          [a.project, a.root],
        );
        await expect(remove(archived.revision)).rejects.toThrow(
          ProjectConflictError,
        );
      } finally {
        await lock.query("ROLLBACK");
        lock.release();
      }
      expect(await read()).toStrictEqual(before);
      const [original, foreign] = before;
      expect(original.jobs).toHaveLength(4);
      expect(original.alerts).toHaveLength(2);
      expect(await remove(archived.revision)).toBe(true);
      expect(await remove(archived.revision)).toBeNull();
      const keepEvent = (row: { event_id: string }) =>
        row.event_id !== a.event && row.event_id !== a.unlinked;
      const keepIncident = (row: { incident_id: string }) =>
        row.incident_id !== a.incident;
      expect(await read()).toStrictEqual([
        {
          ...original,
          pauses: original.pauses.filter((p) => p.page_id !== a.root),
          pages: original.pages.filter((p) => p.id !== a.root),
          observations: original.observations.filter(keepEvent),
          jobs: original.jobs.filter(keepEvent),
          evidence: original.evidence.filter(keepIncident),
          incidents: original.incidents.filter((i) => i.id !== a.incident),
          alerts: original.alerts.filter(keepIncident),
        },
        foreign,
      ]);
    } finally {
      await db.end();
    }
  },
  30000,
);
