import cors from "@fastify/cors";
import Fastify from "fastify";
import rateLimit from "@fastify/rate-limit";
import type { Pool } from "pg";
import { parseObservation } from "../../packages/contracts/index.js";

export async function createApp(
  db: Pool,
  origins: string[] = [],
  allow?: (
    event: ReturnType<typeof parseObservation>,
    origin?: string,
  ) => boolean,
) {
  const app = Fastify({ forceCloseConnections: true, bodyLimit: 4096 });
  await app.register(cors, {
    origin: origins,
    methods: ["POST"],
    allowedHeaders: ["Content-Type"],
  });
  await app.register(rateLimit, { max: 120, timeWindow: "1 minute" });
  app.get("/live", async () => ({ live: true }));
  app.get("/ready", async (_, reply) => {
    try {
      await db.query("SELECT 1 FROM observations, jobs LIMIT 0");
      return { ready: true };
    } catch {
      return reply.code(503).send({ ready: false });
    }
  });
  app.post("/v1/observations", async (req, reply) => {
    let event;
    try {
      event = parseObservation(req.body);
    } catch {
      return reply.code(400).send({ error: "invalid_event" });
    }
    if (
      (event.pagePath && !allow) ||
      (allow && !allow(event, req.headers.origin))
    )
      return reply.code(403).send({ error: "outside_lab" });
    const values = [event.installationId, event.source, event.eventId, event];
    try {
      const insert = await db.query(
        `INSERT INTO observations(installation_id,source,event_id,payload)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (installation_id,source,event_id) DO NOTHING`,
        values,
      );
      // A fresh snapshot sees the winner even after a concurrent insert.
      if (!insert.rowCount) {
        const match = await db.query(
          `SELECT 1 FROM observations WHERE installation_id=$1 AND source=$2
           AND event_id=$3 AND payload=$4::jsonb`,
          values,
        );
        if (!match.rowCount)
          return reply.code(409).send({ error: "event_conflict" });
      }
      return reply.code(202).send({ accepted: true });
    } catch (error) {
      if ((error as { code?: string }).code === "23503")
        return reply.code(400).send({ error: "invalid_event" });
      return reply.code(503).send({ error: "unavailable" });
    }
  });
  return app;
}
