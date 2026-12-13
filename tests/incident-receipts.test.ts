import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { incidentDetails, listIncidents } from "../apps/admin/incidents.js";

test("T4 • primeiro e último recebimentos do incidente além das 50 evidências e após expurgo", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({
    connectionString: process.env.DATABASE_URL,
    options: "-c timezone=America/Sao_Paulo",
  });
  const project = randomUUID();
  const other = randomUUID();
  const installation = randomUUID();
  const external = randomUUID();
  const incident = randomUUID();
  const sibling = randomUUID();
  const outside = randomUUID();
  const event = randomUUID();

  async function check(
    projectId: string,
    id: string,
    firstReceivedAt: string | null,
    lastReceivedAt: string | null,
  ) {
    const expected = { id, firstReceivedAt, lastReceivedAt };
    const list = await listIncidents(db, projectId);
    expect(list?.find((row) => row.id === id)).toMatchObject(expected);
    const detail = await incidentDetails(db, projectId, id);
    expect(detail).toMatchObject(expected);
    return detail!.evidence;
  }

  try {
    await db.query(
      "INSERT INTO projects(id, original_origin) VALUES ($1,$3), ($2,$3)",
      [project, other, "http://127.0.0.1:5010"],
    );
    await db.query(
      "INSERT INTO installations(id, project_id) VALUES ($1,$2), ($3,$4)",
      [installation, project, external, other],
    );
    await db.query(
      `INSERT INTO incidents(id, project_id, hostname) VALUES
       ($1,$2,'copia.test'), ($3,$2,'outra.test'), ($4,$5,'copia.test')`,
      [incident, project, sibling, outside, other],
    );
    expect(await check(project, incident, null, null)).toEqual([]);

    // A ordem de inserção e o horário declarado não determinam os extremos.
    await db.query(
      `WITH inserted AS (
         INSERT INTO observations(installation_id, source, event_id, payload, received_at)
         SELECT $1, CASE WHEN n % 2 = 0 THEN 'runtime' ELSE 'legacy' END,
                CASE WHEN n = 0 THEN $2::uuid ELSE gen_random_uuid() END,
                '{"observedAt":"2020-01-01T00:00:00.000Z"}'::jsonb,
                timestamptz '2025-01-01 21:00:00.123456-03' + n * interval '1 second'
         FROM generate_series(51,0,-1) n
         RETURNING installation_id, source, event_id
       )
       INSERT INTO incident_evidence(project_id, incident_id, installation_id, source, event_id)
       SELECT $3, $4, installation_id, source, event_id FROM inserted`,
      [installation, event, project, incident],
    );

    // Mesmo event_id, alterando apenas a fonte ou a instalação na chave.
    const earlier = "2024-01-01T00:00:00.000Z";
    const later = "2026-01-01T00:00:00.000Z";
    await db.query(
      `INSERT INTO observations(installation_id, source, event_id, payload, received_at)
       VALUES ($1,'legacy',$3,'{}',$4), ($2,'runtime',$3,'{}',$5)`,
      [installation, external, event, earlier, later],
    );
    await db.query(
      `INSERT INTO incident_evidence(project_id, incident_id, installation_id, source, event_id)
       VALUES ($1,$2,$3,'legacy',$7), ($4,$5,$6,'runtime',$7)`,
      [project, sibling, installation, other, outside, external, event],
    );

    const first = "2025-01-02T00:00:00.123Z";
    const last = "2025-01-02T00:00:51.123Z";
    const evidence = await check(project, incident, first, last);
    expect(evidence).toHaveLength(50);
    expect(evidence[0]).toMatchObject({ source: "legacy", receivedAt: last });
    expect(evidence[49].receivedAt).toBe("2025-01-02T00:00:02.123Z");
    expect(await incidentDetails(db, other, incident)).toBeNull();
    expect((await listIncidents(db, other))?.map((row) => row.id)).toEqual([
      outside,
    ]);

    await db.query(
      `DELETE FROM observations o USING incident_evidence e
       WHERE e.incident_id=$1 AND (o.installation_id, o.source, o.event_id)
         = (e.installation_id, e.source, e.event_id)
         AND o.received_at NOT BETWEEN '2025-01-02 00:00:01+00' AND '2025-01-02 00:00:51+00'`,
      [incident],
    );
    await check(
      project,
      incident,
      "2025-01-02T00:00:01.123Z",
      "2025-01-02T00:00:50.123Z",
    );
    await db.query(
      `DELETE FROM observations o USING incident_evidence e
       WHERE e.incident_id=$1 AND (o.installation_id, o.source, o.event_id)
         = (e.installation_id, e.source, e.event_id)`,
      [incident],
    );
    expect(await check(project, incident, null, null)).toEqual([]);
    await check(project, sibling, earlier, earlier);
    await check(other, outside, later, later);
  } finally {
    try {
      await db.query(
        "DELETE FROM observations WHERE installation_id IN ($1,$2)",
        [installation, external],
      );
      await db.query("DELETE FROM incidents WHERE project_id IN ($1,$2)", [
        project,
        other,
      ]);
      await db.query("DELETE FROM installations WHERE id IN ($1,$2)", [
        installation,
        external,
      ]);
      await db.query("DELETE FROM projects WHERE id IN ($1,$2)", [
        project,
        other,
      ]);
    } finally {
      await db.end();
    }
  }
});
