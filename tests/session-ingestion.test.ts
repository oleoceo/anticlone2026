import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { createApp } from "../apps/public/app.js";
import { cleanupExpiredSessionLinks } from "../apps/public/session-links.js";

test("T5 • ingestão vincula fontes por escopo e expira o vínculo sem perder evidências", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const project = randomUUID();
  const other = randomUUID();
  const installationId = randomUUID();
  const sibling = randomUUID();
  const foreign = randomUUID();
  const ids: string[] = [installationId, sibling, foreign];
  const origin = "http://127.0.0.1:4330";
  const copy = "http://127.0.0.1:4331";
  const sessionId = randomUUID();
  const runtime = {
    schemaVersion: 1,
    artifactVersion: "1.1.0",
    installationId,
    eventId: randomUUID(),
    source: "runtime",
    context: "http",
    origin,
  };
  const legacy = { ...runtime, source: "legacy", eventId: randomUUID() };
  const old = { ...legacy, artifactVersion: "1.0.0", eventId: randomUUID() };
  const anotherOrigin = { ...runtime, origin: copy, eventId: randomUUID() };
  const anotherSession = { ...runtime, eventId: randomUUID() };
  const secondId = randomUUID();
  const app = await createApp(
    db,
    [origin, copy],
    (event, header) =>
      event.origin === header && ids.includes(event.installationId),
  );
  async function post(
    payload: typeof runtime & { sessionId?: string; observedAt?: string },
    status = 202,
  ) {
    const response = await app.inject({
      method: "POST",
      url: "/v1/observations",
      headers: { origin: payload.origin },
      payload,
    });
    expect(response.statusCode).toBe(status);
  }
  async function observations() {
    return (
      await db.query<{
        installation_id: string;
        source: string;
        event_id: string;
        payload: typeof runtime;
        session_hash: string | null;
      }>(
        `SELECT installation_id,source,event_id,payload,session_hash FROM public.observations
     WHERE installation_id=ANY($1::uuid[]) ORDER BY installation_id,source,event_id`,
        [ids],
      )
    ).rows;
  }
  async function links() {
    return (
      await db.query<{
        project_id: string;
        installation_id: string;
        origin: string;
        session_hash: string;
      }>(
        `SELECT project_id,installation_id,origin,session_hash FROM public.active_session_links
     WHERE installation_id=ANY($1::uuid[]) ORDER BY installation_id,origin,session_hash`,
        [ids],
      )
    ).rows;
  }

  try {
    await db.query(
      "INSERT INTO projects(id,original_origin) VALUES ($1,$3),($2,$3)",
      [project, other, origin],
    );
    await db.query(
      "INSERT INTO installations(id,project_id) VALUES ($1,$4),($2,$4),($3,$5)",
      [...ids, project, other],
    );
    await post({ ...runtime, sessionId });
    await post({ ...legacy, sessionId: sessionId.toUpperCase() });
    await post({ ...runtime, sessionId });
    await post(
      { ...runtime, sessionId, observedAt: "2026-01-01T00:00:00.000Z" },
      409,
    );
    await post({ ...runtime, sessionId: randomUUID() }, 409);
    await post(old);
    await post({ ...anotherOrigin, sessionId });
    await post({ ...anotherSession, sessionId: secondId });
    await post({ ...runtime, installationId: sibling, sessionId });
    await post({ ...runtime, installationId: foreign, sessionId });

    const before = await observations();
    const active = await links();
    expect(before).toHaveLength(7);
    expect(active).toHaveLength(5);
    const serialized = JSON.stringify([before, active]).toLowerCase();
    for (const id of [sessionId, secondId])
      expect(serialized).not.toContain(id);
    const scoped = new Set<string>();
    for (const payload of [
      runtime,
      legacy,
      old,
      anotherOrigin,
      anotherSession,
      { ...runtime, installationId: sibling },
      { ...runtime, installationId: foreign },
    ]) {
      const row = before.find(
        (o) =>
          o.installation_id === payload.installationId &&
          o.event_id === payload.eventId &&
          o.source === payload.source,
      );
      expect(row?.payload).toStrictEqual(payload);
      if (payload === old) {
        expect(row?.session_hash).toBeNull();
        continue;
      }
      const hash = row?.session_hash;
      if (!hash) throw Error("Vínculo ausente");
      expect(hash).toMatch(/^[a-f0-9]{64}$/);
      scoped.add(hash);
      expect(active).toContainEqual({
        project_id: payload.installationId === foreign ? other : project,
        installation_id: payload.installationId,
        origin: payload.origin,
        session_hash: hash,
      });
    }
    expect(scoped.size).toBe(5);
    const hash = before.find(
      (o) => o.event_id === legacy.eventId,
    )?.session_hash;
    expect(
      before.find(
        (o) =>
          o.installation_id === installationId &&
          o.event_id === runtime.eventId,
      )?.session_hash,
    ).toBe(hash);
    const incident = randomUUID();
    await db.query(
      "INSERT INTO incidents(id,project_id,hostname) VALUES ($1,$2,'sintetico.test')",
      [incident, project],
    );
    await db.query(
      `INSERT INTO incident_evidence(project_id,incident_id,installation_id,source,event_id)
      VALUES ($1,$2,$3,'runtime',$4),($1,$2,$3,'legacy',$5)`,
      [project, incident, installationId, runtime.eventId, legacy.eventId],
    );
    const expired = await db.query(
      `UPDATE active_session_links SET expires_at=statement_timestamp()-interval '1 second'
      WHERE installation_id=$1 AND session_hash=$2`,
      [installationId, hash],
    );
    expect(expired.rowCount).toBe(1);
    await cleanupExpiredSessionLinks(db);
    await cleanupExpiredSessionLinks(db);
    expect(await links()).toStrictEqual(
      active.filter((link) => link.session_hash !== hash),
    );
    expect(await observations()).toStrictEqual(
      before.map((o) =>
        o.session_hash === hash ? { ...o, session_hash: null } : o,
      ),
    );
    const evidence = await db.query(
      "SELECT event_id FROM incident_evidence WHERE project_id=$1 AND incident_id=$2 ORDER BY event_id",
      [project, incident],
    );
    expect(evidence.rows.map((row) => row.event_id)).toEqual(
      [runtime.eventId, legacy.eventId].sort(),
    );
    await post({ ...runtime, eventId: randomUUID(), sessionId });
    expect(
      (
        await db.query(
          "SELECT session_hash FROM observations WHERE installation_id=$1 AND session_hash=$2",
          [installationId, hash],
        )
      ).rowCount,
    ).toBe(0);
  } finally {
    try {
      await app.close();
    } finally {
      await db.end();
    }
  }
});
