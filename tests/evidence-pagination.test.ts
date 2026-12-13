import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { incidentDetails } from "../apps/admin/incidents.js";

test.each(["instalação", "fonte", "evento", "microssegundo"])(
  "T4 • 50+1 evidências, corte por %s e expurgo da posição do cursor",
  async (boundary) => {
    if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
    const db = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 1,
      options: "-c timezone=America/Sao_Paulo",
    });
    const project = randomUUID();
    const other = randomUUID();
    const incident = randomUUID();
    const sibling = randomUUID();
    const outside = randomUUID();
    const [a, b] = [randomUUID(), randomUUID()].sort();
    const external = randomUUID();
    const [low, high] = [randomUUID(), randomUUID()].sort();
    // Invertemos as chaves menos significativas para detectar precedência incorreta.
    const anchor = {
      installationId: boundary === "microssegundo" ? b : a,
      source: boundary === "fonte" ? "legacy" : "runtime",
      eventId: boundary === "evento" ? low : high,
      observedAt: "2025-01-01T00:00:01.000Z",
    };
    const tail = {
      installationId: boundary === "instalação" ? b : a,
      source:
        boundary === "instalação" || boundary === "microssegundo"
          ? "legacy"
          : "runtime",
      eventId: boundary === "evento" ? high : low,
      observedAt: "2025-01-01T00:00:02.000Z",
    };

    async function insert(
      projectId: string,
      incidentId: string,
      event: typeof anchor,
      micros: number,
    ) {
      await db.query(
        `WITH inserted AS (
           INSERT INTO observations(installation_id, source, event_id, payload, received_at)
           VALUES ($1,$2,$3,jsonb_build_object('observedAt',$4::text),
                   timestamptz '2025-01-02 00:00:00.123456+00' + $5::int * interval '1 microsecond')
           RETURNING installation_id,source,event_id
         )
         INSERT INTO incident_evidence(project_id,incident_id,installation_id,source,event_id)
         SELECT $6,$7,installation_id,source,event_id FROM inserted`,
        [
          event.installationId,
          event.source,
          event.eventId,
          event.observedAt,
          micros,
          projectId,
          incidentId,
        ],
      );
    }

    try {
      await db.query("BEGIN");
      await db.query(
        "INSERT INTO projects(id, original_origin) VALUES ($1,$3), ($2,$3)",
        [project, other, "http://127.0.0.1:5010"],
      );
      await db.query(
        "INSERT INTO installations(id,project_id) VALUES ($1,$4),($2,$4),($3,$5)",
        [a, b, external, project, other],
      );
      await db.query(
        `INSERT INTO incidents(id,project_id,hostname) VALUES
         ($1,$2,'copia.test'), ($3,$2,'outra.test'), ($4,$5,'copia.test')`,
        [incident, project, sibling, outside, other],
      );
      await db.query(
        `WITH inserted AS (
           INSERT INTO observations(installation_id,source,event_id,payload,received_at)
           SELECT $1,'runtime',gen_random_uuid(),'{}',
                  timestamptz '2025-01-02 00:00:00.123456+00' + n * interval '1 microsecond'
           FROM generate_series(1,49) n
           RETURNING installation_id,source,event_id
         )
         INSERT INTO incident_evidence(project_id,incident_id,installation_id,source,event_id)
         SELECT $2,$3,installation_id,source,event_id FROM inserted`,
        [a, project, incident],
      );
      await insert(other, outside, { ...tail, installationId: external }, -2);
      await insert(project, sibling, { ...tail, eventId: randomUUID() }, -3);
      await insert(
        project,
        incident,
        tail,
        boundary === "microssegundo" ? -1 : 0,
      );
      await insert(project, incident, anchor, 0);

      const first = await incidentDetails(db, project, incident);
      expect(first?.evidence).toHaveLength(50);
      expect(first?.evidence[49]).toMatchObject({
        installationId: anchor.installationId,
        source: anchor.source,
        observedAt: anchor.observedAt,
      });
      expect(first!.runtime + first!.legacy).toBe(51);
      const cursor = first!.nextEvidenceCursor;
      if (!cursor) throw Error("Faltou o cursor da segunda página");
      expect(
        await incidentDetails(db, project, incident, "inválido"),
      ).toBeNull();
      expect(await incidentDetails(db, other, incident, cursor)).toBeNull();
      expect(await incidentDetails(db, project, outside)).toBeNull();

      const beforePurge = await incidentDetails(db, project, incident, cursor);
      expect(beforePurge?.evidence).toHaveLength(1);
      expect(beforePurge?.nextEvidenceCursor).toBeNull();

      await db.query(
        "DELETE FROM observations WHERE installation_id=$1 AND source=$2 AND event_id=$3",
        [anchor.installationId, anchor.source, anchor.eventId],
      );
      const second = await incidentDetails(db, project, incident, cursor);
      expect(second?.evidence).toEqual(beforePurge?.evidence);
      expect(second?.evidence).toMatchObject([
        {
          installationId: tail.installationId,
          source: tail.source,
          observedAt: tail.observedAt,
          receivedAt: "2025-01-02T00:00:00.123Z",
        },
      ]);
      expect(second?.nextEvidenceCursor).toBeNull();
      expect(second!.runtime + second!.legacy).toBe(50);
      const refreshed = await incidentDetails(db, project, incident);
      expect(refreshed?.evidence).toHaveLength(50);
      expect(refreshed?.nextEvidenceCursor).toBeNull();
      expect(refreshed?.evidence[49]).toEqual(second?.evidence[0]);
    } finally {
      try {
        await db.query("ROLLBACK");
      } finally {
        await db.end();
      }
    }
  },
);
