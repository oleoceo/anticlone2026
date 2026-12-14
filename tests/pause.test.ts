import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { lab } from "../apps/lab/index.js";
import { processOne } from "../apps/worker/index.js";

test.each(["alerts_paused", "archived"] as const)(
  "T3 • %s preserva a fila e suprime o alerta de incidentes abertos durante a pausa",
  async (column) => {
    if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
    const db = new Pool({ connectionString: process.env.DATABASE_URL });
    const local = await lab(db);
    const origin = local.urls[1];

    async function observe(eventId = randomUUID()) {
      const response = await fetch(local.endpoint, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          installationId: local.id,
          eventId,
          schemaVersion: 1,
          source: "legacy",
          artifactVersion: "1.0.0",
          context: "http",
          origin,
        }),
      });
      expect(response.status).toBe(202);
      return eventId;
    }

    async function pause(value: boolean) {
      await db.query(`UPDATE projects SET ${column} = $2 WHERE id = $1`, [
        local.project,
        value,
      ]);
    }

    async function history() {
      const { rows } = await db.query(
        `SELECT i.alert_suppressed AS suppressed, count(e.event_id)::int AS evidence,
              q.id, q.attempted_at, q.sent_at
       FROM incidents i
       LEFT JOIN incident_evidence e ON e.incident_id = i.id
       LEFT JOIN outbox q ON q.incident_id = i.id AND q.type = 'initial'
       WHERE i.project_id = $1
       GROUP BY i.id, q.id
       ORDER BY i.closed_at NULLS LAST`,
        [local.project],
      );
      return rows;
    }

    try {
      expect((await fetch(origin)).ok).toBe(true);
      await observe();
      expect(await processOne(db, local.id, origin)).toBe(true);
      const [queued] = await history();
      expect(queued).toEqual({
        suppressed: false,
        evidence: 1,
        id: expect.any(String),
        attempted_at: null,
        sent_at: null,
      });

      const lock = await db.connect();
      try {
        await lock.query("BEGIN");
        const {
          rows: [owner],
        } = await lock.query("SELECT pg_backend_pid() AS id");
        await lock.query(`UPDATE projects SET ${column}=true WHERE id=$1`, [
          local.project,
        ]);
        const competing = local.drain();
        const blocked = async () =>
          (
            await db.query(
              "SELECT EXISTS (SELECT FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))) AS waiting",
              [owner.id],
            )
          ).rows[0].waiting;
        await expect.poll(blocked, { timeout: 3000 }).toBe(true);
        const other = await lab(db);
        try {
          await db.query(
            "WITH opened AS (INSERT INTO incidents(project_id,hostname) VALUES($1,'127.0.0.1') RETURNING id) INSERT INTO outbox(incident_id,installation_id) SELECT id,$2 FROM opened",
            [other.project, other.id],
          );
          expect(await other.drain()).toBe(true);
          expect(other.messages).toHaveLength(1);
        } finally {
          await other.close();
        }
        await lock.query("COMMIT");
        expect(await competing).toBe(false);
      } finally {
        await lock.query("ROLLBACK");
        lock.release();
      }
      await observe();
      expect(await local.drain()).toBe(false);
      const pending = { ...queued, evidence: 2 };
      expect(await history()).toEqual([pending]);

      await db.query(
        "UPDATE incidents SET closed_at = now() WHERE project_id = $1",
        [local.project],
      );
      const event = await observe();
      expect(await local.drain()).toBe(false);
      expect(local.messages).toHaveLength(0);
      const suppressed = {
        suppressed: true,
        evidence: 1,
        id: null,
        attempted_at: null,
        sent_at: null,
      };
      expect(await history()).toEqual([pending, suppressed]);

      await expect(
        db.query(
          "INSERT INTO outbox(incident_id,installation_id) SELECT id,$2 FROM incidents WHERE project_id=$1 AND alert_suppressed",
          [local.project, local.id],
        ),
      ).rejects.toMatchObject({
        code: "23503",
        constraint: "outbox_initial_allowed",
      });
      await pause(false);
      await observe(event);
      await observe();
      expect(await local.drain()).toBe(true);
      expect(await local.drain()).toBe(false);
      expect(local.messages).toHaveLength(1);
      const {
        rows: [attempt],
      } = await db.query(
        `SELECT t.token,t.via,t.state,t.receipt_at,
                a.sent_at=t.receipt_at AS reconciled
           FROM notification_attempts t JOIN outbox a ON a.id=t.outbox_id
          WHERE t.outbox_id=$1 AND a.installation_id=$2`,
        [queued.id, local.id],
      );
      // Another lab can reconcile the durable receipt before SMTP returns.
      expect(attempt).toMatchObject({
        state: "accepted",
        receipt_at: expect.any(Date),
      });
      if (attempt.via === "receipt") expect(attempt.reconciled).toBe(true);
      else expect(attempt.via).toBe("smtp");
      expect(attempt.token).not.toBe(queued.id);
      expect(local.messages[0]).toContain(`<${attempt.token}@example.test>`);
      expect(await history()).toEqual([
        {
          ...pending,
          attempted_at: expect.any(Date),
          sent_at: expect.any(Date),
        },
        { ...suppressed, evidence: 2 },
      ]);
    } finally {
      await local.close();
      await db.end();
    }
  },
  15000,
);
