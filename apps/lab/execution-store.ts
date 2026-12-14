import type { Pool, PoolClient } from "pg";
import {
  advanceExecution,
  type Execution,
  type ExecutionDecision,
  type ExecutionEvent,
} from "../../packages/policies/execution.js";

type Instance = {
  projectId: string;
  installationId: string;
  original: string;
  copy: string;
};

function requireMatch(value: unknown): asserts value {
  if (!value) throw new TypeError("Prova local indisponível.");
}

async function clock(client: PoolClient) {
  const {
    rows: [row],
  } = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
  return row.now.toISOString();
}

// Bloquear os pais antes do vínculo, na mesma ordem da exclusão. A consulta
// seguinte ao lock enxerga edições de política/CTA já confirmadas.
async function lockScope(client: PoolClient, d: ExecutionDecision) {
  requireMatch(
    (
      await client.query(
        "SELECT FROM public.projects WHERE id=$1 AND original_origin=$2 AND NOT archived FOR SHARE",
        [d.projectId, d.original],
      )
    ).rowCount,
  );
  const {
    rows: [page],
  } = await client.query<{ id: string }>(
    `
    SELECT id FROM public.pages
    WHERE project_id=$1 AND path=$2 AND NOT archived FOR SHARE`,
    [d.projectId, d.path],
  );
  requireMatch(page);
  // A mesma linha serializa criação, transições, renovação externa e expurgo.
  const link = await client.query(
    `
    SELECT FROM public.active_session_links
    WHERE project_id=$1 AND installation_id=$2 AND origin=$3 AND session_hash=$4
      AND expires_at >= $5 AND expires_at > clock_timestamp() FOR UPDATE`,
    [d.projectId, d.installationId, d.origin, d.sessionHash, d.expiresAt],
  );
  requireMatch(link.rowCount);
  return page.id;
}

// Exigir revisões atuais na decisão e antes do início. Uma resposta tardia
// pertence à tentativa já iniciada, mesmo após uma nova edição da política.
async function validateStart(
  client: PoolClient,
  d: ExecutionDecision,
  pageId: string,
) {
  const index =
    ["paid", "organic", "referral", "unknown"].indexOf(d.category) +
    1 +
    (d.action === "conversion" ? 4 : 0);
  const result = await client.query(
    `
    SELECT FROM public.projects p
    JOIN public.pages g ON g.project_id=p.id
    LEFT JOIN public.policy_history h ON h.project_id=p.id AND h.revision=p.policy_revision
    WHERE p.id=$1 AND g.id=$2 AND g.revision=$3 AND p.policy_revision=$4
      AND p.percentage_revision=$5 AND g.first_served_at IS NOT NULL
      AND ($6::smallint IS NULL OR p.protection_rates[$7]=$6)
      AND ($8='page' OR EXISTS (
        SELECT FROM public.page_ctas c
        JOIN LATERAL (SELECT revision,destination FROM public.cta_history
          WHERE cta_id=c.id ORDER BY seq DESC LIMIT 1) v ON true
        WHERE c.project_id=p.id AND c.page_id=g.id AND c.source=$9
          AND v.revision=$10 AND v.destination=$11))
      AND (NOT $12::boolean OR (NOT g.paused AND
        CASE WHEN $8='page' THEN h.page_enabled AND NOT h.page_paused AND h.page_destination=$11
          ELSE h.conversion_enabled AND NOT h.conversion_paused END))
      AND NOT EXISTS (SELECT FROM public.authorized_origins WHERE project_id=p.id AND origin=$13)
      AND NOT EXISTS (SELECT FROM public.authorized_paths WHERE project_id=p.id AND origin=$13 AND path=g.path)
      AND EXISTS (
        SELECT FROM public.incident_evidence e
        JOIN public.incidents i ON i.project_id=e.project_id AND i.id=e.incident_id
        JOIN public.observations o USING(installation_id,source,event_id)
        WHERE e.project_id=p.id AND e.installation_id=$14 AND i.closed_at IS NULL
          AND i.hostname='127.0.0.1' AND o.session_hash=$15 AND o.payload->>'origin'=$13
          AND o.payload->>'context'='http' AND o.payload->>'pagePath'=g.path
          AND (e.page_id IS NULL OR e.page_id=g.id))`,
    [
      d.projectId,
      pageId,
      d.revisions.page,
      d.revisions.policies,
      d.revisions.percentages,
      d.percentage,
      index,
      d.action,
      d.cta,
      d.revisions.cta,
      d.destination,
      d.eligible,
      d.origin,
      d.installationId,
      d.sessionHash,
    ],
  );
  requireMatch(result.rowCount);
}

// Colunas fixas. O PostgreSQL compara inclusive os horários sem truncar microssegundos.
async function snapshot(
  client: PoolClient,
  d: ExecutionDecision,
  pageId: string,
) {
  const columns = {
    attempt_id: d.attemptId,
    project_id: d.projectId,
    installation_id: d.installationId,
    origin: d.origin,
    session_hash: d.sessionHash,
    page_id: pageId,
    path: d.path,
    original: d.original,
    action: d.action,
    category: d.category,
    cta: d.cta,
    destination: d.destination,
    page_revision: d.revisions.page,
    cta_revision: d.revisions.cta,
    policy_revision: d.revisions.policies,
    percentage_revision: d.revisions.percentages,
    eligible: d.eligible,
    selected: d.selected,
    percentage: d.percentage,
    evaluated_at: d.evaluatedAt,
    expires_at: d.expiresAt,
  };
  const keys = Object.keys(columns);
  const params = Object.values(columns);
  const inserted = await client.query(
    `INSERT INTO public.execution_attempts (${keys.join(",")})
    VALUES (${keys.map((_, i) => "$" + (i + 1)).join(",")}) ON CONFLICT (attempt_id) DO NOTHING`,
    params,
  );
  if (inserted.rowCount) return true;
  const match = await client.query(
    `SELECT FROM public.execution_attempts WHERE attempt_id=$1 AND
    ${keys
      .slice(1)
      .map((key, i) => key + " IS NOT DISTINCT FROM $" + (i + 2))
      .join(" AND ")} FOR UPDATE`,
    params,
  );
  requireMatch(match.rowCount);
  return false;
}

async function replay(client: PoolClient, d: ExecutionDecision, now: string) {
  const { rows } = await client.query<{
    ordinal: number;
    kind: ExecutionEvent["kind"];
    occurred_at: Date;
    status: number | null;
  }>(
    `
    SELECT ordinal,kind,occurred_at,status FROM public.execution_events
    WHERE attempt_id=$1 ORDER BY ordinal`,
    [d.attemptId],
  );
  let prior = advanceExecution(null, d, null, now);
  for (const { ordinal, kind, occurred_at, status } of rows) {
    requireMatch(ordinal === prior.events.length + 1);
    const signal = {
      kind,
      at: occurred_at.toISOString(),
      ...(status === null ? {} : { status }),
      ...(kind === "destination"
        ? { origin: d.original, path: d.destination }
        : {}),
    };
    prior = advanceExecution(prior, d, signal, now);
  }
  return prior;
}

// Uso interno. O servidor fornece o escopo da instância e os sinais de destino.
export function createExecutionStore(db: Pool, instance: Instance) {
  const write = transaction(db, instance);
  // Eventos explícitos passam inalterados pela validação de #216A.
  return (input: unknown, signal: unknown = null) => write(input, () => signal);
}

type InternalSignal =
  | "navigation"
  | "click"
  | "pageDeadline"
  | "redirect"
  | "uncertain"
  | 200
  | 503;

// Horário do banco após adquirir os bloqueios, sem ajustar eventos externos.
export function createLabRecorder(
  db: Pool,
  instance: Instance,
  withinPageDeadline?: () => boolean,
) {
  const write = transaction(db, instance, withinPageDeadline);
  return (d: ExecutionDecision, signal: InternalSignal | null = null) =>
    write(d, (at, decision) => {
      if (signal === null) return null;
      if (signal === 200 || signal === 503)
        return {
          kind: "destination",
          at,
          status: signal,
          origin: decision.original,
          path: decision.destination,
        };
      if (signal === "redirect") return { kind: signal, at, status: 303 };
      return { kind: signal, at };
    });
}

function transaction(
  db: Pool,
  { projectId, installationId, original, copy }: Instance,
  withinPageDeadline?: () => boolean,
) {
  return async (
    input: unknown,
    event: (now: string, d: ExecutionDecision) => unknown,
  ): Promise<Execution> => {
    let client: PoolClient;
    try {
      client = await db.connect();
    } catch {
      throw new Error("Falha ao persistir prova local.");
    }
    let discard = false;
    try {
      await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
      const d = advanceExecution(
        null,
        input,
        null,
        await clock(client),
      ).decision;
      requireMatch(
        d.projectId === projectId &&
          d.installationId === installationId &&
          d.original === original &&
          d.origin === copy,
      );
      const pageId = await lockScope(client, d);
      const created = await snapshot(client, d, pageId);
      const prior = await replay(client, d, await clock(client));
      const timestamp = await clock(client);
      let result = advanceExecution(prior, d, event(timestamp, d), timestamp);
      let added = result.events[prior.events.length];
      if (created || added?.kind === "navigation" || added?.kind === "click")
        await validateStart(client, d, pageId);
      // A espera pelos locks pode consumir toda a janela da página.
      if (
        added?.kind === "navigation" &&
        withinPageDeadline &&
        !withinPageDeadline()
      ) {
        const now = await clock(client);
        result = advanceExecution(
          prior,
          d,
          { kind: "pageDeadline", at: now },
          now,
        );
        added = result.events[prior.events.length];
      }
      if (added) {
        const write = await client.query(
          `
          INSERT INTO public.execution_events(attempt_id,ordinal,kind,occurred_at,status)
          VALUES ($1,$2,$3,$4,$5)`,
          [
            d.attemptId,
            result.events.length,
            added.kind,
            added.at,
            "status" in added ? added.status : null,
          ],
        );
        requireMatch(write.rowCount);
      }
      requireMatch((await clock(client)) < d.expiresAt);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        discard = true;
      }
      if (error instanceof TypeError)
        throw new TypeError("Prova local indisponível.");
      throw new Error("Falha ao persistir prova local.");
    } finally {
      client.release(discard);
    }
  };
}
