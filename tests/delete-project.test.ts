import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { deleteProject } from "../apps/admin/delete-project.js";
import { ProjectConflictError } from "../apps/admin/projects.js";

test("T4 • confirmação exige o UUID do alvo e a revisão antes de consultar o banco", async () => {
  const db = new Pool();
  await db.end();
  const id = randomUUID();
  const revision = randomUUID();
  const valid = { revision, confirmId: id };
  for (const input of [
    null,
    [],
    {},
    { revision },
    { confirmId: id },
    { ...valid, confirmId: randomUUID() },
    { ...valid, confirmId: [id] },
    { ...valid, revision: "inválida" },
    { ...valid, revision: [revision] },
    { ...valid, archived: true },
    Object.create(valid),
  ]) {
    await expect(deleteProject(db, id, input, randomUUID())).rejects.toThrow(
      TypeError,
    );
  }
});

async function seed(db: Pool) {
  const id = randomUUID();
  const revision = randomUUID();
  const installation = randomUUID();
  const page = randomUUID();
  const incident = randomUUID();
  const legacy = randomUUID();
  const alert = randomUUID();
  const event = randomUUID();
  await db.query(
    `INSERT INTO projects(id,name,original_origin,revision,archived)
     VALUES ($1,'Homônimo T4','http://127.0.0.1:5100',$2,true)`,
    [id, revision],
  );
  await db.query(
    `WITH configured AS (
       UPDATE projects SET policies_saved=true WHERE id=$1 RETURNING id,policy_revision
     )
     INSERT INTO policy_history(project_id,revision,page_enabled,page_paused,page_destination,conversion_enabled,conversion_paused)
     SELECT id,policy_revision,true,false,'/vendas',false,false FROM configured`,
    [id],
  );
  await db.query("INSERT INTO installations(id,project_id) VALUES ($1,$2)", [
    installation,
    id,
  ]);
  await db.query(
    "INSERT INTO pages(id,project_id,path) VALUES ($1,$2,'/vendas')",
    [page, id],
  );
  await db.query(
    "INSERT INTO authorized_origins(project_id,origin) VALUES ($1,'http://127.0.0.1:5101')",
    [id],
  );
  await db.query(
    "INSERT INTO authorized_paths(project_id,origin,path) VALUES ($1,'http://127.0.0.1:5102','/vendas')",
    [id],
  );
  await db.query(
    `INSERT INTO observations(installation_id,source,event_id,payload)
     VALUES ($1,'runtime',$2,'{"pagePath":"/vendas"}'),($1,'legacy',$2,'{}')`,
    [installation, event],
  );
  await db.query(
    `INSERT INTO incidents(id,project_id,hostname)
     VALUES ($1,$3,'copia.test'),($2,$3,'legado.test')`,
    [incident, legacy, id],
  );
  await db.query(
    `INSERT INTO incident_evidence(project_id,incident_id,installation_id,source,event_id,
       page_checked_at,page_id,page_served,page_archived)
     VALUES ($1,$2,$3,'runtime',$4,now(),$5,true,false)`,
    [id, incident, installation, event, page],
  );
  await db.query(
    `INSERT INTO outbox(id,incident_id,installation_id,attempted_at,sent_at)
     VALUES ($1,$2,$3,now(),now()),(gen_random_uuid(),$4,NULL,NULL,NULL)`,
    [alert, incident, installation, legacy],
  );
  await db.query(
    `INSERT INTO notification_attempts(outbox_id,recipient,attempted_at,state,receipt_at,via)
     VALUES ($1,'owner@example.test',now(),'accepted',now(),'receipt')`,
    [alert],
  );
  await db.query(
    `INSERT INTO distribution_history(project_id,installation_id,revision,
       previous_bootstrap,previous_legacy,current_bootstrap,current_legacy)
     VALUES ($1,$2,gen_random_uuid(),'1.0.0','alias','alias','alias')`,
    [id, installation],
  );
  await db.query(
    `INSERT INTO endpoint_history(project_id,installation_id,revision,
       previous_mode,previous_runtime,previous_legacy,current_mode,current_runtime,current_legacy)
     VALUES ($1,$2,gen_random_uuid(),'individual','alternate','default','shared','default','default')`,
    [id, installation],
  );
  return { id, revision, installation, page, incident, legacy, alert };
}

// Consultar também pelas chaves originais dos dependentes, mesmo sem o projeto.
async function snapshot(db: Pool, p: Awaited<ReturnType<typeof seed>>) {
  const rows: Record<string, unknown[]> = {};
  for (const [table, column, ids] of [
    ["projects", "id", [p.id]],
    ...[
      "installations",
      "pages",
      "authorized_origins",
      "authorized_paths",
      "incidents",
      "incident_evidence",
      "distribution_history",
      "endpoint_history",
      "policy_history",
    ].map((table) => [table, "project_id", [p.id]] as const),
    ["observations", "installation_id", [p.installation]],
    ["jobs", "installation_id", [p.installation]],
    ["outbox", "incident_id", [p.incident, p.legacy]],
    ["notification_attempts", "outbox_id", [p.alert]],
  ] as const) {
    rows[table] = (
      await db.query(
        `SELECT to_jsonb(t) AS value FROM public.${table} t WHERE ${column}=ANY($1::uuid[]) ORDER BY value`,
        [ids],
      )
    ).rows;
  }
  return rows;
}

test("T4 • exclusão integral do arquivado preserva homônimo, conflitos e rollback", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({
    connectionString: process.env.DATABASE_URL,
    lock_timeout: 500,
  });
  try {
    const a = await seed(db);
    const b = await seed(db);
    const read = () => Promise.all([snapshot(db, a), snapshot(db, b)]);
    const stale = a.revision;
    a.revision = randomUUID();
    await db.query("UPDATE projects SET revision=$2 WHERE id=$1", [
      a.id,
      a.revision,
    ]);
    const input = { confirmId: a.id, revision: a.revision };
    const remove = () => deleteProject(db, a.id, input, b.installation);
    const before = await read();
    for (const rows of Object.values(before[0]))
      expect(rows.length).toBeGreaterThan(0);
    async function conflict(action: () => Promise<unknown>) {
      const previous = await read();
      await expect(action()).rejects.toThrow(ProjectConflictError);
      expect(await read()).toStrictEqual(previous);
    }
    await conflict(() =>
      deleteProject(db, a.id, { ...input, revision: stale }, b.installation),
    );
    await conflict(() => deleteProject(db, a.id, input, a.installation));
    await db.query("UPDATE projects SET archived=false WHERE id=$1", [a.id]);
    await conflict(remove);
    await db.query("UPDATE projects SET archived=true WHERE id=$1", [a.id]);

    // Cruzar um vínculo por vez para detectar verificações em apenas um sentido.
    for (const [owner, other] of [
      [a, b],
      [b, a],
    ]) {
      await db.query("UPDATE outbox SET installation_id=$2 WHERE id=$1", [
        owner.alert,
        other.installation,
      ]);
      await conflict(remove);
      await db.query("UPDATE outbox SET installation_id=$2 WHERE id=$1", [
        owner.alert,
        owner.installation,
      ]);
    }
    expect(await read()).toStrictEqual(before);

    const worker = await db.connect();
    try {
      await worker.query("BEGIN");
      await worker.query(
        "SELECT id FROM jobs WHERE installation_id=$1 FOR UPDATE",
        [a.installation],
      );
      await conflict(remove);
      await worker.query("ROLLBACK");
      await worker.query("BEGIN");
      await worker.query("SELECT id FROM outbox WHERE id=$1 FOR UPDATE", [
        a.alert,
      ]);
      await conflict(remove);
    } finally {
      await worker.query("ROLLBACK");
      worker.release();
    }
    // A evidência deve ser removida antes da página. Bloquear só a página
    // força erro de banco e exige restauração integral da transação.
    const lock = await db.connect();
    try {
      await lock.query("BEGIN");
      await lock.query("SELECT id FROM pages WHERE id=$1 FOR UPDATE", [a.page]);
      await expect(remove()).rejects.toMatchObject({ code: "55P03" });
    } finally {
      await lock.query("ROLLBACK");
      lock.release();
    }
    expect(await read()).toStrictEqual(before);
    for (const state of ["pending", "uncertain"]) {
      await db.query(
        `UPDATE notification_attempts SET state=$2,via=NULL,
        reason=CASE WHEN $2='uncertain' THEN 'transport' END WHERE outbox_id=$1`,
        [a.alert, state],
      );
      await conflict(remove);
    }
    await db.query(
      "UPDATE notification_attempts SET state='accepted',via='receipt',reason=NULL WHERE outbox_id=$1",
      [a.alert],
    );
    expect(await read()).toStrictEqual(before);
    await db.query(
      "UPDATE projects SET original_origin='https://outside.test' WHERE id=$1",
      [a.id],
    );
    await conflict(remove);
    await db.query(
      "UPDATE projects SET original_origin='http://127.0.0.1:5100' WHERE id=$1",
      [a.id],
    );
    await db.query(
      "UPDATE jobs SET status='leased',lease_token=gen_random_uuid(),lease_until=now()+interval '1 minute' WHERE installation_id=$1",
      [a.installation],
    );
    await conflict(remove);
    await db.query(
      "UPDATE jobs SET status='pending',lease_token=NULL,lease_until=NULL WHERE installation_id=$1",
      [a.installation],
    );
    await db.query(
      "UPDATE outbox SET attempted_at=now() WHERE incident_id=$1",
      [a.legacy],
    );
    await conflict(remove);
    await db.query("UPDATE outbox SET attempted_at=NULL WHERE incident_id=$1", [
      a.legacy,
    ]);
    await db.query("UPDATE outbox SET sent_at=NULL WHERE id=$1", [a.alert]);
    await db.query(
      "UPDATE notification_attempts SET state='uncertain',via=NULL,receipt_at=NULL,reason='transport' WHERE outbox_id=$1",
      [a.alert],
    );
    await conflict(remove);
    await db.query(
      "UPDATE notification_attempts SET state='rejected',reason=NULL,stage='recipient',smtp_code=550 WHERE outbox_id=$1",
      [a.alert],
    );
    const concurrent = await Promise.all([remove(), remove()]);
    expect(concurrent).toHaveLength(2);
    expect(concurrent).toContain(true);
    expect(concurrent).toContain(null);
    expect(await remove()).toBeNull();
    const [deleted, preserved] = await read();
    for (const [table, rows] of Object.entries(deleted))
      expect(rows, table).toEqual([]);
    expect(preserved).toStrictEqual(before[1]);
  } finally {
    await db.end();
  }
}, 30000);
