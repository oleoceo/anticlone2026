import { overview } from "../apps/admin/overview.js";
import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, expect, it } from "vitest";
import { createExecutionStore } from "../apps/lab/execution-store.js";
import {
  cleanupExpiredSessionLinks,
  refreshSessionLink,
  sessionLookupHash,
} from "../apps/public/session-links.js";
import { deletePage } from "../apps/admin/delete-page.js";
import { deleteProject } from "../apps/admin/delete-project.js";
import type { ExecutionDecision } from "../packages/policies/execution.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw Error("use scripts/check.sh");
const db = new Pool({ connectionString });
afterAll(async () => {
  await db.end();
});
const hash = () => randomBytes(32).toString("hex");

async function fixture() {
  const projectId = randomUUID(),
    installationId = randomUUID(),
    pageId = randomUUID(),
    sessionId = randomUUID(),
    sessionHash = hash();
  const original = "http://127.0.0.1:53216",
    copy = "http://127.0.0.1:53217";
  const scope = { projectId, installationId, original, copy };
  const revisions = {
    page: randomUUID(),
    policies: randomUUID(),
    percentages: randomUUID(),
    cta: null,
  };
  const ctaRevision = randomUUID();
  await db.query(
    `INSERT INTO projects(id,original_origin,policy_revision,policies_saved,percentage_revision,protection_rates)
    VALUES($1,$2,$3,true,$4,ARRAY[100,0,0,0,100,0,0,0]::smallint[])`,
    [projectId, original, revisions.policies, revisions.percentages],
  );
  await db.query(
    `INSERT INTO policy_history(project_id,revision,page_enabled,page_paused,page_destination,conversion_enabled,conversion_paused,conversion_destination)
    VALUES ($1,$2,true,false,'/',true,false,'/vendas')`,
    [projectId, revisions.policies],
  );
  await db.query("INSERT INTO installations(id,project_id) VALUES ($1,$2)", [
    installationId,
    projectId,
  ]);
  await db.query(
    `INSERT INTO pages(id,project_id,path,revision,first_served_at,last_served_at)
    VALUES ($1,$2,'/vendas',$3,now(),now())`,
    [pageId, projectId, revisions.page],
  );
  await db.query(
    `WITH c AS (INSERT INTO page_ctas(project_id,page_id,source) VALUES ($1,$2,'/checkout') RETURNING id)
    INSERT INTO cta_history(cta_id,revision,name,destination) SELECT id,$3,'Teste','/checkout/premium' FROM c`,
    [projectId, pageId, ctaRevision],
  );
  const {
    rows: [link],
  } = await db.query(
    `INSERT INTO active_session_links(project_id,installation_id,origin,lookup_hash,session_hash,expires_at)
    VALUES ($1,$2,$3,$4,$5,now()+interval '24 hours') RETURNING expires_at::text AS exact,expires_at`,
    [
      projectId,
      installationId,
      copy,
      sessionLookupHash(projectId, installationId, copy, sessionId),
      sessionHash,
    ],
  );
  const event = randomUUID();
  await db.query(
    `INSERT INTO observations(installation_id,source,event_id,payload,session_hash)
    VALUES($1,'runtime',$2,jsonb_build_object('origin',$3::text,'pagePath','/vendas','context','http'),$4)`,
    [installationId, event, copy, sessionHash],
  );
  await db.query(
    `WITH i AS (INSERT INTO incidents(project_id,hostname) VALUES($1,'127.0.0.1') RETURNING id)
    INSERT INTO incident_evidence(project_id,incident_id,installation_id,source,event_id)
    SELECT $1,id,$2,'runtime',$3 FROM i`,
    [projectId, installationId, event],
  );
  const at = (
    await db.query("SELECT clock_timestamp() AS t")
  ).rows[0].t.toISOString();
  const page = {
    attemptId: randomUUID(),
    projectId,
    installationId,
    origin: copy,
    original,
    sessionHash,
    path: "/vendas",
    action: "page",
    cta: null,
    destination: "/",
    revisions,
    category: "paid",
    percentage: 100,
    eligible: true,
    selected: true,
    evaluatedAt: at,
    expiresAt: link.expires_at.toISOString(),
  } as const satisfies ExecutionDecision;
  const cta = {
    ...page,
    attemptId: randomUUID(),
    action: "conversion",
    cta: "/checkout",
    destination: "/checkout/premium",
    revisions: { ...revisions, cta: ctaRevision },
  } as const satisfies ExecutionDecision;
  const nav = { kind: "navigation", at },
    click = { kind: "click", at },
    arrival = {
      kind: "destination",
      at,
      origin: original,
      path: "/",
      status: 200,
    };
  const save = createExecutionStore(db, scope);
  return {
    scope,
    pageId,
    page,
    cta,
    nav,
    click,
    arrival,
    save,
    sessionId,
    exact: link.exact,
  };
}

async function counts(attemptId: string) {
  return (
    await db.query(
      `SELECT (SELECT count(*)::int FROM execution_attempts WHERE attempt_id=$1) attempts,
    (SELECT count(*)::int FROM execution_events WHERE attempt_id=$1) events`,
      [attemptId],
    )
  ).rows[0];
}

it("T5 • decisão, 303, incerteza e chegada ordenados no mesmo instante sem renovar", async () => {
  const { page, nav, arrival, save, exact, scope } = await fixture();
  expect((await save(page)).state).toBe("selected");
  expect((await save(page, nav)).state).toBe("attempted");
  const redirect = { kind: "redirect", status: 303, at: nav.at },
    uncertain = { kind: "uncertain", at: nav.at };
  expect((await save(page, redirect)).state).toBe("attempted");
  expect((await save(page, uncertain)).state).toBe("uncertain");
  await db.query(
    "UPDATE projects SET percentage_revision=gen_random_uuid() WHERE id=$1",
    [page.projectId],
  );
  const done = await createExecutionStore(db, scope)(page, arrival);
  expect(done.state).toBe("arrived");
  expect(done.events).toEqual([nav, redirect, uncertain, arrival]);
  for (const e of done.events) expect(await save(page, e)).toEqual(done);
  expect(await counts(page.attemptId)).toEqual({ attempts: 1, events: 4 });
  expect(
    (
      await db.query(
        "SELECT expires_at::text AS exact FROM active_session_links WHERE installation_id=$1",
        [page.installationId],
      )
    ).rows,
  ).toEqual([{ exact }]);
});

it("T5 • concorrência na criação e no destino preserva o primeiro terminal", async () => {
  const { page, nav, arrival, save } = await fixture();
  const starts = await Promise.all([save(page, nav), save(page, nav)]);
  expect(starts[0]).toEqual(starts[1]);
  const results = await Promise.allSettled([
    save(page, arrival),
    save(page, { ...arrival, status: 503 }),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([
    "fulfilled",
    "rejected",
  ]);
  const winner = results[0].status === "fulfilled" ? 200 : 503;
  const done = await save(page, { ...arrival, status: winner });
  expect(done.state).toBe(winner === 200 ? "arrived" : "failed");
  await expect(
    save(page, { ...arrival, status: winner === 200 ? 503 : 200 }),
  ).rejects.toThrow(TypeError);
  expect(await counts(page.attemptId)).toEqual({ attempts: 1, events: 2 });
});

it("T5 • recusa troca de escopo, revisão, destino ou dados livres e revalida antes de iniciar", async () => {
  const { page, cta, click, nav, save, scope } = await fixture();
  const other = await fixture();
  for (const patch of [
    { projectId: other.page.projectId },
    { installationId: other.page.installationId },
    { origin: page.original },
    { sessionHash: other.page.sessionHash },
    { path: "/" },
    { destination: "/vendas" },
    { sessionId: randomUUID() },
    { percentage: 50 },
  ]) {
    await expect(save({ ...page, ...patch })).rejects.toThrow(TypeError);
  }
  for (const key of ["page", "policies", "percentages"] as const) {
    await expect(
      save({
        ...page,
        revisions: { ...page.revisions, [key]: other.page.revisions[key] },
      }),
    ).rejects.toThrow(TypeError);
  }
  await expect(
    save({
      ...cta,
      revisions: { ...cta.revisions, cta: other.cta.revisions.cta },
    }),
  ).rejects.toThrow(TypeError);
  await expect(save({ ...cta, cta: "/checkout/basico" })).rejects.toThrow(
    TypeError,
  );
  await expect(save({ ...cta, destination: "/checkout" })).rejects.toThrow(
    TypeError,
  );
  await expect(save(page, { ...nav, error: "private" })).rejects.toThrow(
    TypeError,
  );
  expect(await counts(page.attemptId)).toEqual({ attempts: 0, events: 0 });
  await save(page);
  await save(cta);
  await expect(
    other.save({ ...other.page, attemptId: page.attemptId }),
  ).rejects.toThrow(TypeError);
  await expect(
    save({ ...page, eligible: false, selected: false }),
  ).rejects.toThrow(TypeError);
  await db.query(
    `INSERT INTO cta_history(cta_id,name,destination)
    SELECT id,'Outro','/checkout' FROM page_ctas WHERE project_id=$1`,
    [scope.projectId],
  );
  await expect(save(cta, click)).rejects.toThrow(TypeError);
  await db.query(
    "UPDATE projects SET policy_revision=gen_random_uuid() WHERE id=$1",
    [scope.projectId],
  );
  await expect(save(page, nav)).rejects.toThrow(TypeError);
  expect(await counts(page.attemptId)).toEqual({ attempts: 1, events: 0 });
});

it("T5 • cancelamento e CTA independentes, sem chegada inferida", async () => {
  const { page, cta, click, arrival, nav, save } = await fixture();
  const cancel = { kind: "pageDeadline", at: nav.at };
  expect((await save(page, cancel)).state).toBe("cancelled");
  await expect(save(page, nav)).rejects.toThrow(TypeError);
  await expect(save(cta, cancel)).rejects.toThrow(TypeError);
  expect((await save(cta, click)).state).toBe("attempted");
  await expect(save(cta, arrival)).rejects.toThrow(TypeError);
  expect(
    (await save(cta, { ...arrival, path: cta.destination, status: 503 })).state,
  ).toBe("failed");
});

it("T5 • expurgo vence gravador bloqueado, sem ressuscitar o vínculo", async () => {
  const { page, save, nav, arrival, scope } = await fixture();
  const sibling = await fixture();
  await save(page, nav);
  await sibling.save(sibling.page, sibling.nav);
  const owner = await db.connect();
  const writer = new Pool({ connectionString, max: 1 });
  let pending: Promise<unknown> | undefined;
  try {
    const {
      rows: [{ pid }],
    } = await writer.query("SELECT pg_backend_pid() pid");
    await owner.query("BEGIN");
    await owner.query(
      "UPDATE active_session_links SET expires_at=now() WHERE installation_id=$1",
      [page.installationId],
    );
    pending = createExecutionStore(writer, scope)(page, arrival);
    const refused = expect(pending).rejects.toThrow(TypeError);
    await expect
      .poll(
        async () =>
          (
            await owner.query(
              "SELECT pg_backend_pid()=ANY(pg_blocking_pids($1)) AS blocked",
              [pid],
            )
          ).rows[0].blocked,
      )
      .toBe(true);
    await cleanupExpiredSessionLinks(owner);
    await owner.query("COMMIT");
    await refused;
  } finally {
    await owner.query("ROLLBACK");
    owner.release();
    await pending?.catch(() => undefined);
    await writer.end();
  }
  await expect(save(page, nav)).rejects.toThrow(TypeError);
  expect(await counts(page.attemptId)).toEqual({ attempts: 0, events: 0 });
  expect(await counts(sibling.page.attemptId)).toEqual({
    attempts: 1,
    events: 1,
  });
});

it("T5 • vencimento impede gravação antes da limpeza e expurga todas as ações", async () => {
  const { page, cta, click, nav, arrival, save } = await fixture();
  await save(page, nav);
  await save(cta, click);
  await db.query(
    "UPDATE active_session_links SET expires_at=now() WHERE installation_id=$1",
    [page.installationId],
  );
  await expect(save(page, arrival)).rejects.toThrow(TypeError);
  await cleanupExpiredSessionLinks(db);
  for (const d of [page, cta])
    expect(await counts(d.attemptId)).toEqual({ attempts: 0, events: 0 });
});

it.each(["page", "project"])(
  "T5 • exclusão definitiva de %s remove as provas",
  async (target) => {
    const { page, pageId, nav, save } = await fixture();
    await save(page, nav);
    if (target === "page") {
      await db.query("UPDATE pages SET archived=true WHERE id=$1", [pageId]);
      expect(
        await deletePage(
          db,
          page.projectId,
          pageId,
          { revision: page.revisions.page, confirmId: pageId },
          randomUUID(),
        ),
      ).toBe(true);
    } else {
      const {
        rows: [{ revision }],
      } = await db.query(
        "UPDATE projects SET archived=true WHERE id=$1 RETURNING revision",
        [page.projectId],
      );
      expect(
        await deleteProject(
          db,
          page.projectId,
          { revision, confirmId: page.projectId },
          randomUUID(),
        ),
      ).toBe(true);
    }
    expect(await counts(page.attemptId)).toEqual({ attempts: 0, events: 0 });
    await expect(save(page, nav)).rejects.toThrow(TypeError);
  },
);

it("T5 • falha de INSERT do evento reverte também a decisão", async () => {
  const { page, nav, scope } = await fixture();
  const owner = await db.connect(),
    writer = new Pool({ connectionString, lock_timeout: 250 });
  try {
    await owner.query("BEGIN");
    await owner.query("LOCK TABLE public.execution_events IN SHARE MODE");
    await expect(
      createExecutionStore(writer, scope)(page, nav),
    ).rejects.toThrow("Falha ao persistir prova local.");
  } finally {
    await owner.query("ROLLBACK");
    owner.release();
    await writer.end();
  }
  expect(await counts(page.attemptId)).toEqual({ attempts: 0, events: 0 });
});

it("T5 • hash igual em outra origem exige evidência própria e sobrevive ao expurgo isolado", async () => {
  const { page, nav, scope, save } = await fixture();
  const copy = "http://127.0.0.1:53218";
  const sibling = { ...page, origin: copy, attemptId: randomUUID() };
  const write = createExecutionStore(db, { ...scope, copy });
  await save(page, nav);
  await db.query(
    `INSERT INTO active_session_links(project_id,installation_id,origin,lookup_hash,session_hash,expires_at)
    SELECT project_id,installation_id,$2,$3,session_hash,expires_at FROM active_session_links WHERE installation_id=$1`,
    [page.installationId, copy, hash()],
  );
  await expect(write(sibling, nav)).rejects.toThrow(TypeError);
  const event = randomUUID();
  await db.query(
    `INSERT INTO observations(installation_id,source,event_id,payload,session_hash)
    VALUES($1,'legacy',$2,jsonb_build_object('origin',$3::text,'pagePath','/vendas','context','http'),$4)`,
    [page.installationId, event, copy, page.sessionHash],
  );
  await db.query(
    `INSERT INTO incident_evidence(project_id,incident_id,installation_id,source,event_id)
    SELECT project_id,id,$2,'legacy',$3 FROM incidents WHERE project_id=$1`,
    [page.projectId, page.installationId, event],
  );
  await write(sibling, nav);
  await db.query(
    "UPDATE active_session_links SET expires_at=now() WHERE installation_id=$1 AND origin=$2",
    [page.installationId, page.origin],
  );
  await cleanupExpiredSessionLinks(db);
  expect(await counts(page.attemptId)).toEqual({ attempts: 0, events: 0 });
  expect((await write(sibling, nav)).state).toBe("attempted");
  expect(await counts(sibling.attemptId)).toEqual({ attempts: 1, events: 1 });
});

it("T5 • o prazo próprio da tentativa vence mesmo com o vínculo ativo", async () => {
  const { page, cta, nav, click, save, exact } = await fixture();
  await save(page, nav);
  const active = await save(cta, click);
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    // Simula o prazo anterior à renovação, isolado de limpezas paralelas.
    await client.query(
      "UPDATE execution_attempts SET expires_at=clock_timestamp() WHERE attempt_id=$1",
      [page.attemptId],
    );
    for (let pass = 0; pass < 2; pass++) {
      await cleanupExpiredSessionLinks(client);
      const retained = await client.query(
        `SELECT a.attempt_id, e.kind, s.expires_at::text AS expiry, o.session_hash
         FROM active_session_links s
         JOIN execution_attempts a USING(project_id,installation_id,origin,session_hash)
         JOIN execution_events e USING(attempt_id)
         JOIN observations o ON o.installation_id=s.installation_id
         WHERE s.installation_id=$1`,
        [page.installationId],
      );
      expect(retained.rows).toEqual([
        {
          attempt_id: cta.attemptId,
          kind: "click",
          expiry: exact,
          session_hash: page.sessionHash,
        },
      ]);
    }
    await client.query("COMMIT");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
  expect(await counts(page.attemptId)).toEqual({ attempts: 0, events: 0 });
  expect(await save(cta, click)).toEqual(active);
});

it("T5 • renovar o vínculo não estende o prazo da prova anterior", async () => {
  const { page, nav, arrival, cta, click, save, sessionId, exact } =
    await fixture();
  const { installationId, origin, sessionHash } = page;
  const short = {
    ...page,
    expiresAt: new Date(Date.parse(page.evaluatedAt) + 2000).toISOString(),
  };
  await save(short, nav);
  const renewed = await refreshSessionLink(
    db,
    installationId,
    origin,
    sessionId,
  );
  expect(renewed).toBe(sessionHash);
  const { rows } = await db.query(
    `SELECT s.expires_at::text AS expiry, s.expires_at > $2::timestamptz AS extended,
            a.expires_at = $3::timestamptz AND a.expires_at > clock_timestamp() AS unchanged
       FROM active_session_links s
       JOIN execution_attempts a USING(project_id,installation_id,origin,session_hash)
      WHERE a.attempt_id=$1`,
    [short.attemptId, exact, short.expiresAt],
  );
  expect(rows).toMatchObject([{ extended: true, unchanged: true }]);
  const active = await save(cta, click);
  await expect
    .poll(
      async () =>
        (
          await db.query(
            "SELECT clock_timestamp() >= $1::timestamptz AS expired",
            [short.expiresAt],
          )
        ).rows[0].expired,
      { timeout: 5000 },
    )
    .toBe(true);
  await expect(save(short, arrival)).rejects.toThrow(TypeError);
  await cleanupExpiredSessionLinks(db);
  expect(await counts(short.attemptId)).toEqual({ attempts: 0, events: 0 });
  expect(await counts(cta.attemptId)).toEqual({ attempts: 1, events: 1 });
  expect(await save(cta, click)).toEqual(active);
  const retained = await db.query(
    `SELECT s.expires_at::text AS expiry, o.session_hash
       FROM active_session_links s JOIN observations o USING(installation_id,session_hash)
      WHERE s.installation_id=$1 AND s.origin=$2`,
    [installationId, origin],
  );
  expect(retained.rows).toEqual([
    { expiry: rows[0].expiry, session_hash: sessionHash },
  ]);
}, 10000);

it("T5 • falha SQL no expurgo reverte vínculo, prova e evento antes da nova tentativa", async () => {
  const { page, nav, save } = await fixture();
  await save(page, nav);
  const blocker = await db.connect();
  const client = await db.connect().catch((error) => {
    blocker.release();
    throw error;
  });
  try {
    await blocker.query("BEGIN");
    const locked = await blocker.query(
      "SELECT FROM observations WHERE installation_id=$1 FOR UPDATE",
      [page.installationId],
    );
    expect(locked.rowCount).toBe(1);
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout='250ms'");
    // A expiração fica invisível às demais limpezas da suíte.
    await client.query(
      "UPDATE active_session_links SET expires_at=now() WHERE installation_id=$1",
      [page.installationId],
    );
    await client.query("SAVEPOINT cleanup");
    await expect(cleanupExpiredSessionLinks(client)).rejects.toMatchObject({
      code: "55P03",
    });
    await client.query("ROLLBACK TO SAVEPOINT cleanup");
    await blocker.query("ROLLBACK");
    const restored = await client.query(
      `SELECT e.kind, o.session_hash
       FROM active_session_links s JOIN execution_attempts a USING(project_id,installation_id,origin,session_hash)
       JOIN execution_events e USING(attempt_id)
       JOIN observations o USING(installation_id,session_hash)
       WHERE a.attempt_id=$1 AND s.expires_at <= statement_timestamp()`,
      [page.attemptId],
    );
    expect(restored.rows).toEqual([
      { kind: "navigation", session_hash: page.sessionHash },
    ]);
    await cleanupExpiredSessionLinks(client);
    await client.query("COMMIT");
  } finally {
    const results = await Promise.allSettled(
      [blocker, client].map((connection) => connection.query("ROLLBACK")),
    );
    blocker.release(results[0].status === "rejected");
    client.release(results[1].status === "rejected");
    for (const result of results)
      if (result.status === "rejected") throw result.reason;
  }
  expect(await counts(page.attemptId)).toEqual({ attempts: 0, events: 0 });
  expect(
    (
      await db.query(
        "SELECT FROM active_session_links WHERE installation_id=$1",
        [page.installationId],
      )
    ).rowCount,
  ).toBe(0);
  expect(
    (
      await db.query(
        "SELECT session_hash FROM observations WHERE installation_id=$1",
        [page.installationId],
      )
    ).rows,
  ).toEqual([{ session_hash: null }]);
});

it("T5 • chegadas usam destino 200, domínio, período e validade própria", async () => {
  const { page, nav, arrival, cta, click, save } = await fixture();
  const read = async (domain?: string) =>
    (await overview(db, page.projectId, 7, domain))!.arrivals;
  const empty = { page: 0, conversion: 0 };
  await save(page, nav);
  await save(page, { kind: "redirect", status: 303, at: nav.at });
  await save(cta, click);
  await save(cta, { ...arrival, path: cta.destination, status: 503 });
  expect(await read()).toEqual(empty);
  await save(page, arrival);
  await save(page, arrival);
  expect(await read("127.0.0.1")).toEqual({ page: 1, conversion: 0 });
  expect(await read("other.test")).toEqual(empty);
  expect(
    (await overview(db, page.projectId, {
      from: "2000-01-01",
      to: "2000-01-01",
    }))!.arrivals,
  ).toEqual(empty);
  await db.query(
    "UPDATE execution_attempts SET expires_at=clock_timestamp() WHERE attempt_id=$1",
    [page.attemptId],
  );
  expect(await read()).toEqual(empty);
});

it("T5 • chegadas respeitam arquivo, projetos, limites UTC e vencimento do vínculo", async () => {
  const a = await fixture();
  const b = await fixture();
  await a.save(a.page, a.nav);
  await a.save(a.page, a.arrival);
  await b.save(b.cta, b.click);
  await b.save(b.cta, { ...b.arrival, path: b.cta.destination });
  // Uma conexão mantém o mesmo snapshot para comparar o total global.
  const snapshot = new Pool({ connectionString, max: 1 });
  try {
    await snapshot.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    await snapshot.query("SET LOCAL TIME ZONE 'America/Sao_Paulo'");
    const period = { from: "2024-02-29", to: "2024-02-29" };
    const read = async (id: string | null) =>
      (await overview(snapshot, id, period))!.arrivals;
    const one = { page: 1, conversion: 0 };
    const zero = { page: 0, conversion: 0 };
    for (const [stamp, expected] of [
      ["2024-02-28T23:59:59.999999Z", zero],
      ["2024-02-29T00:00:00Z", one],
      ["2024-03-01T00:00:00Z", zero],
      ["2024-02-29T23:59:59.999999Z", one],
    ] as const) {
      await snapshot.query(
        "UPDATE execution_events SET occurred_at=$2 WHERE attempt_id=$1 AND kind='destination'",
        [a.page.attemptId, stamp],
      );
      expect(await read(a.page.projectId)).toEqual(expected);
    }
    await snapshot.query(
      "UPDATE execution_events SET occurred_at='2024-02-29T12:00:00Z' WHERE attempt_id=$1 AND kind='destination'",
      [b.cta.attemptId],
    );
    expect(await read(b.page.projectId)).toEqual({ page: 0, conversion: 1 });
    const before = await read(null);
    await snapshot.query("UPDATE projects SET archived=true WHERE id=$1", [
      a.page.projectId,
    ]);
    expect(await read(null)).toEqual({ ...before, page: before.page - 1 });
    expect(await read(a.page.projectId)).toEqual(one);
    await snapshot.query(
      "UPDATE active_session_links SET expires_at=statement_timestamp() WHERE installation_id=$1",
      [a.page.installationId],
    );
    expect(await read(a.page.projectId)).toEqual(zero);
    expect(await read(b.page.projectId)).toEqual({ page: 0, conversion: 1 });
  } finally {
    try {
      await snapshot.query("ROLLBACK");
    } finally {
      await snapshot.end();
    }
  }
});

it("B14 • agrega por projeto e exclui CTA vencido, fora do período ou de outro domínio", async () => {
  const a = await fixture(),
    b = await fixture();
  for (const f of [a, b]) {
    await f.save(f.cta, f.click);
    await f.save(f.cta, { ...f.arrival, path: f.cta.destination });
  }
  const snapshot = new Pool({ connectionString, max: 1 });
  try {
    await snapshot.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    const period = { from: "2018-04-17", to: "2018-04-17" };
    const read = async (id: string | null, domain?: string) =>
      (await overview(snapshot, id, period, domain))!.estimate;
    await snapshot.query(
      "UPDATE execution_events SET occurred_at='2018-04-17T01:00:00Z' WHERE attempt_id IN ($1,$2) AND kind='destination'",
      [a.cta.attemptId, b.cta.attemptId],
    );
    await snapshot.query(
      "UPDATE projects SET ticket_cents=9700,conversion_bps=500 WHERE id=$1",
      [a.page.projectId],
    );
    expect(await read(null)).toMatchObject({
      arrivals: 2,
      included: 1,
      revenueCents: "485",
      parameters: null,
    });
    expect((await read(a.page.projectId, "other.test")).revenueCents).toBe("0");
    expect(
      (await overview(snapshot, a.page.projectId, 7))!.estimate.arrivals,
    ).toBe(0);
    await snapshot.query(
      "UPDATE projects SET ticket_cents=2000,conversion_bps=2500 WHERE id=$1",
      [b.page.projectId],
    );
    expect(await read(null)).toMatchObject({
      arrivals: 2,
      included: 2,
      revenueCents: "985",
    });
    await snapshot.query("UPDATE projects SET archived=true WHERE id=$1", [
      b.page.projectId,
    ]);
    expect((await read(null)).revenueCents).toBe("485");
    expect((await read(b.page.projectId)).revenueCents).toBe("500");
    await snapshot.query(
      "UPDATE active_session_links SET expires_at=statement_timestamp() WHERE project_id=$1",
      [a.page.projectId],
    );
    expect(await read(null)).toMatchObject({ arrivals: 0, revenueCents: "0" });
  } finally {
    try {
      await snapshot.query("ROLLBACK");
    } finally {
      await snapshot.end();
    }
  }
});

it("T5 • sessões por ação usam avaliação UTC, sem somar reavaliações ou inferir 303", async () => {
  const a = await fixture(),
    b = await fixture();
  await a.save(a.page, { kind: "pageDeadline", at: a.nav.at });
  await a.save({ ...a.page, attemptId: randomUUID() });
  await b.save(b.page, b.nav);
  await b.save(b.page, b.arrival);
  const snapshot = new Pool({ connectionString, max: 1 });
  try {
    await snapshot.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    await snapshot.query("SET LOCAL TIME ZONE 'America/Sao_Paulo'");
    const read = async (id: string | null, domain?: string) =>
      (await overview(snapshot, id, 7, domain))!.actionSessions.page;
    const selected = {
      evaluated: 1,
      eligible: 1,
      selected: 1,
      attempted: 0,
      redirected: 0,
      arrived: 0,
    };
    expect(await read(a.page.projectId)).toEqual(selected);
    expect(await read(b.page.projectId)).toEqual({
      ...selected,
      attempted: 1,
      arrived: 1,
    });
    expect((await read(null, "other.test")).evaluated).toBe(0);
    const before = await read(null, "127.0.0.1");
    await snapshot.query("UPDATE projects SET archived=true WHERE id=$1", [
      b.page.projectId,
    ]);
    const after = await read(null, "127.0.0.1");
    expect(after.evaluated).toBe(before.evaluated - 1);
    expect(after.arrived).toBe(before.arrived - 1);

    // A decisão foi tomada no último instante de ontem e a chegada ocorreu hoje.
    const {
      rows: [{ yesterday }],
    } = await snapshot.query(
      `UPDATE execution_attempts
       SET evaluated_at=date_trunc('day',now(),'UTC')-interval '1 microsecond',
           expires_at=date_trunc('day',now(),'UTC')+interval '24 hours'-interval '1 microsecond'
       WHERE attempt_id=$1
       RETURNING to_char(evaluated_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS yesterday`,
      [b.page.attemptId],
    );
    const prior = (await overview(snapshot, b.page.projectId, {
      from: yesterday,
      to: yesterday,
    }))!;
    expect(prior.arrivals.page).toBe(0);
    expect(prior.actionSessions.page.arrived).toBe(1);
    await snapshot.query(
      "UPDATE execution_attempts SET expires_at=statement_timestamp() WHERE project_id=$1",
      [a.page.projectId],
    );
    expect((await read(a.page.projectId)).evaluated).toBe(0);
    await snapshot.query(
      "UPDATE active_session_links SET expires_at=statement_timestamp() WHERE project_id=$1",
      [b.page.projectId],
    );
    expect((await read(b.page.projectId)).arrived).toBe(0);
  } finally {
    try {
      await snapshot.query("ROLLBACK");
    } finally {
      await snapshot.end();
    }
  }
});
