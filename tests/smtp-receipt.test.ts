import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { lab } from "../apps/lab/index.js";
import {
  finishAttempt,
  recordReceipt,
  reconcileReceipts,
} from "../apps/worker/attempts.js";

test("T3 • recibo SMTP vinculado à tentativa e reconciliação após reinício", async () => {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString });
  const local = await lab(db);
  const other = randomUUID();

  async function fixture(state: "pending" | "uncertain" | "rejected") {
    const id = randomUUID();
    const token = randomUUID();
    await db.query(
      `WITH occurrence AS (
         INSERT INTO incidents(project_id, hostname)
         VALUES ($1, $2) RETURNING id
       )
       INSERT INTO outbox(id, incident_id, installation_id, type, attempted_at)
       SELECT $3, id, $4, 'initial', statement_timestamp() FROM occurrence`,
      [local.project, state + ".test", id, local.id],
    );
    await db.query(
      `INSERT INTO notification_attempts(outbox_id, token, recipient, attempted_at, state)
       SELECT id, $2, 'owner@example.test', attempted_at, 'pending'
       FROM outbox WHERE id=$1`,
      [id, token],
    );
    if (state === "uncertain")
      await db.query(
        "UPDATE notification_attempts SET state='uncertain', reason='transport' WHERE outbox_id=$1",
        [id],
      );
    if (state === "rejected")
      await db.query(
        `UPDATE notification_attempts SET state='rejected', stage='recipient',
         smtp_code=550 WHERE outbox_id=$1`,
        [id],
      );
    return { id, token };
  }

  async function read(pool: Pool, id: string) {
    const result = await pool.query<{ state: string; sent: string | null }>(
      `SELECT a.state, to_char(o.sent_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS sent
       FROM outbox o JOIN notification_attempts a ON a.outbox_id=o.id WHERE o.id=$1`,
      [id],
    );
    expect(result.rows).toHaveLength(1);
    return result.rows[0];
  }

  let pending, uncertain, rejected;
  try {
    await db.query("INSERT INTO installations(id,project_id) VALUES ($1,$2)", [
      other,
      local.project,
    ]);
    pending = await fixture("pending");
    expect(await recordReceipt(db, local.id, randomUUID())).toBe(false);
    expect(await recordReceipt(db, other, pending.token)).toBe(false);
    await reconcileReceipts(db);
    expect((await read(db, pending.id)).sent).toBeNull();

    uncertain = await fixture("uncertain");
    rejected = await fixture("rejected");
    expect(await recordReceipt(db, local.id, pending.token)).toBe(true);
    expect(await recordReceipt(db, local.id, pending.token)).toBe(false);
    await finishAttempt(db, local.id, pending.token, {
      kind: "rejected",
      stage: "final",
      smtpCode: 450,
      permanence: "temporary",
    });
    expect(await recordReceipt(db, local.id, uncertain.token)).toBe(true);
    await recordReceipt(db, local.id, rejected.token);
  } finally {
    try {
      await local.close();
    } finally {
      await db.end();
    }
  }

  // O coletor e o pool anteriores já não existem. Só o recibo persistido sobrevive.
  const restarted = new Pool({ connectionString });
  try {
    await reconcileReceipts(restarted);
    const confirmed = await read(restarted, pending.id);
    const recovered = await read(restarted, uncertain.id);
    expect(confirmed.sent).not.toBeNull();
    expect(confirmed.state).toBe("accepted");
    expect(recovered.sent).not.toBeNull();
    expect(recovered.state).toBe(confirmed.state);
    expect(recovered.state).not.toBe("uncertain");
    expect(await read(restarted, rejected.id)).toEqual({
      state: "rejected",
      sent: null,
    });

    await recordReceipt(restarted, local.id, pending.token);
    await recordReceipt(restarted, local.id, uncertain.token);
    await reconcileReceipts(restarted);
    expect(await read(restarted, pending.id)).toEqual(confirmed);
    expect(await read(restarted, uncertain.id)).toEqual(recovered);
    expect(await read(restarted, rejected.id)).toEqual({
      state: "rejected",
      sent: null,
    });
  } finally {
    await restarted.end();
  }
}, 30000);
