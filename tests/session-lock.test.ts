import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, it } from "vitest";
import { refreshSessionLink } from "../apps/public/session-links.js";

it("T5 • vínculo vencido enquanto a renovação espera o lock recebe nova chave", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const project = randomUUID(),
    installation = randomUUID(),
    session = randomUUID(),
    origin = "http://127.0.0.1:4331";
  const owner = await db.connect();
  const writer = await db.connect();
  let pending: Promise<string | null> | undefined;
  try {
    await owner.query(
      "INSERT INTO projects(id,original_origin) VALUES ($1,$2)",
      [project, origin],
    );
    await owner.query(
      "INSERT INTO installations(id,project_id) VALUES ($1,$2)",
      [installation, project],
    );
    const before = await refreshSessionLink(
      owner,
      installation,
      origin,
      session,
    );
    expect(before).not.toBeNull();
    await owner.query(
      "INSERT INTO observations(installation_id,source,event_id,payload,session_hash) VALUES ($1,'runtime',$2,'{}',$3)",
      [installation, randomUUID(), before],
    );
    const {
      rows: [{ pid }],
    } = await writer.query("SELECT pg_backend_pid() pid");
    await owner.query("BEGIN");
    await owner.query(
      "UPDATE active_session_links SET expires_at=statement_timestamp() WHERE installation_id=$1",
      [installation],
    );
    pending = refreshSessionLink(writer, installation, origin, session);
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
    await owner.query("COMMIT");
    const after = await pending;
    expect(after).not.toBeNull();
    expect(after).not.toBe(before);
    expect(
      (
        await owner.query(
          "SELECT session_hash FROM observations WHERE installation_id=$1",
          [installation],
        )
      ).rows,
    ).toEqual([{ session_hash: null }]);
  } finally {
    await owner.query("ROLLBACK");
    await pending?.catch(() => undefined);
    owner.release();
    writer.release();
    await db.end();
  }
});
