import { listIncidentCenter } from "../apps/admin/incident-center.js";
import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { incidentDetails } from "../apps/admin/incidents.js";
import { cleanupExpiredSessionLinks } from "../apps/public/session-links.js";
import { linkedSessionMetrics } from "../packages/analytics/session-metrics.js";

test("T5 • sessões do incidente abrangem todas as evidências retidas antes do cursor", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const project = randomUUID(),
    other = randomUUID();
  const incident = randomUUID(),
    sibling = randomUUID(),
    outside = randomUUID();
  const a = randomUUID(),
    b = randomUUID(),
    external = randomUUID();
  const origin = "http://127.0.0.1:5511",
    alternate = "http://127.0.0.1:5512";
  const hash = randomBytes(32).toString("hex"),
    distinct = randomBytes(32).toString("hex");

  async function link(installation: string, url: string, key = hash) {
    await db.query(
      `INSERT INTO active_session_links
      (project_id,installation_id,origin,lookup_hash,session_hash,expires_at)
      VALUES ($1,$2,$3,$4,$5,now()+interval '1 hour')`,
      [
        installation === external ? other : project,
        installation,
        url,
        randomBytes(32).toString("hex"),
        key,
      ],
    );
  }

  async function add(
    id: string,
    installation: string,
    url: string,
    key: string | null,
    count = 1,
  ) {
    await db.query(
      `WITH inserted AS (
      INSERT INTO observations(installation_id,source,event_id,payload,received_at,session_hash)
      SELECT $1,CASE WHEN n%2=0 THEN 'legacy' ELSE 'runtime' END,gen_random_uuid(),
        jsonb_build_object('origin',$2::text,'context','http','pagePath','/vendas',
          'artifactVersion','1.1.0','observedAt','2025-01-01T00:00:00.000Z'),
        $7::timestamptz+n*interval '1 second',$3
      FROM generate_series(1,$4::int) n
      RETURNING installation_id,source,event_id)
      INSERT INTO incident_evidence(project_id,incident_id,installation_id,source,event_id)
      SELECT $5,$6,installation_id,source,event_id FROM inserted`,
      [
        installation,
        url,
        key,
        count,
        id === outside ? other : project,
        id,
        id === sibling
          ? "2024-12-31T00:00:00Z"
          : count === 50
            ? "2025-01-01T00:01:00Z"
            : "2025-01-01T00:00:00Z",
      ],
    );
  }

  async function check(unlinked: number, sessions: number, total: number) {
    const expected = linkedSessionMetrics(unlinked, sessions);
    const center = await listIncidentCenter(db, { project });
    expect(center.items.find((item) => item.id === incident)).toMatchObject({
      sessionMetrics: expected,
    });
    expect(JSON.stringify(center)).not.toContain(hash);
    const first = await incidentDetails(db, project, incident);
    expect(first).toMatchObject({ sessionMetrics: expected });
    expect(JSON.stringify(first)).not.toContain(hash);
    expect(first?.evidence).toHaveLength(Math.min(total, 50));
    if (total <= 50) {
      expect(first?.nextEvidenceCursor).toBeNull();
      return;
    }
    if (!first?.nextEvidenceCursor) throw Error("Faltou cursor de evidências");
    const next = await incidentDetails(
      db,
      project,
      incident,
      first.nextEvidenceCursor,
    );
    expect(next).toMatchObject({
      sessionMetrics: expected,
      nextEvidenceCursor: null,
    });
    expect(next?.evidence).toHaveLength(total - 50);
  }

  try {
    await db.query("BEGIN");
    await db.query(
      `INSERT INTO projects(id,original_origin) VALUES
      ($1,'http://127.0.0.1:5510'),($2,'http://127.0.0.1:5513')`,
      [project, other],
    );
    await db.query(
      "INSERT INTO installations(id,project_id) VALUES ($1,$4),($2,$4),($3,$5)",
      [a, b, external, project, other],
    );
    await db.query(
      `INSERT INTO incidents(id,project_id,hostname,opened_at,closed_at) VALUES
      ($1,$4,'127.0.0.1','2025-01-01T00:00:00Z',NULL),
      ($2,$4,'127.0.0.1','2024-12-31T00:00:00Z','2024-12-31T23:59:59Z'),
      ($3,$5,'127.0.0.1','2025-01-01T00:00:00Z',NULL)`,
      [incident, sibling, outside, project, other],
    );
    await link(external, origin);
    await add(outside, external, origin, hash);
    await add(sibling, a, origin, null);
    expect(await incidentDetails(db, other, incident)).toBeNull();
    await check(0, 0, 0);

    // As duas fontes compartilham uma sessão. As outras ficam além da primeira página.
    await add(incident, a, origin, hash, 50);
    await check(50, 0, 50);
    await link(a, origin);
    await check(0, 1, 50);
    await add(incident, b, origin, hash);
    await add(incident, a, alternate, hash);
    await check(2, 1, 52);
    await link(b, origin);
    await link(a, alternate);
    await check(0, 3, 52);
    await add(incident, a, origin, distinct);
    await add(incident, a, origin, null);
    await check(2, 3, 54);
    await link(a, origin, distinct);
    await check(1, 4, 54);

    await db.query(
      "UPDATE active_session_links SET expires_at=now() WHERE installation_id=$1 AND origin=$2 AND session_hash=$3",
      [a, origin, hash],
    );
    await check(51, 3, 54);
    await cleanupExpiredSessionLinks(db);
    await check(51, 3, 54);
    await db.query(
      "UPDATE active_session_links SET expires_at=now() WHERE project_id=$1",
      [project],
    );
    await check(54, 0, 54);
    await cleanupExpiredSessionLinks(db);
    await check(54, 0, 54);
    expect(await incidentDetails(db, other, outside)).toMatchObject({
      sessionMetrics: linkedSessionMetrics(0, 1),
    });
  } finally {
    try {
      await db.query("ROLLBACK");
    } finally {
      await db.end();
    }
  }
});
