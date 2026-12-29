import cors from "@fastify/cors";
import type { PoolClient } from "pg";
import {
  type LocalScope,
  cleanupExpiredSessionLinks,
  refreshSessionLink,
} from "./session-links.js";
import Fastify, {
  type FastifyInstance,
  type RouteHandlerMethod,
} from "fastify";
import { EVENTS_PATH, EVENT_PATHS } from "../../packages/contracts/events.js";
import rateLimit from "@fastify/rate-limit";
import type { Pool } from "pg";
import { parseObservation } from "../../packages/contracts/index.js";

export async function createApp(
  db: Pool,
  config: string[] | (LocalScope & { checkReady?: () => Promise<void> }) = [],
  allow?: (
    event: ReturnType<typeof parseObservation>,
    origin?: string,
  ) => boolean,
  heartbeatInstallation?: string,
  registerAssets?: (app: FastifyInstance) => Promise<void>,
) {
  const scope = Array.isArray(config) ? undefined : config;
  const origins = Array.isArray(config)
    ? config
    : [config.original, config.copy];
  if (scope) {
    heartbeatInstallation = scope.installation;
    // Only the synthetic site process can attest that a page was served.
    allow = (event, origin) =>
      event.installationId === scope.installation &&
      event.context ===
        (scope.original.startsWith("https://") ? "https" : "http") &&
      !!origin &&
      origins.includes(origin) &&
      origin === event.origin &&
      event.pagePath === undefined;
  }
  async function current(client: Pool | PoolClient) {
    if (!scope) return true;
    const result = await client.query(
      `SELECT FROM public.installations i JOIN public.projects p ON p.id=i.project_id
    WHERE i.id=$1 AND i.project_id=$2 AND p.original_origin=$3 AND NOT p.archived FOR SHARE OF p,i`,
      [scope.installation, scope.project, scope.original],
    );
    return result.rowCount === 1;
  }
  const app = Fastify({ forceCloseConnections: true, bodyLimit: 4096 });
  let expiryTimer: ReturnType<typeof setInterval> | undefined;
  app.addHook("onReady", async () => {
    await cleanupExpiredSessionLinks(db, scope);
    expiryTimer = setInterval(
      () => {
        void cleanupExpiredSessionLinks(db, scope).catch(() => undefined);
      },
      5 * 60 * 1000,
    );
    expiryTimer.unref();
  });
  app.addHook("onClose", async () => {
    if (expiryTimer) clearInterval(expiryTimer);
  });
  await app.register(cors, {
    origin: origins,
    methods: ["GET", "POST"],
    allowedHeaders: ["Content-Type"],
  });
  await app.register(rateLimit, { max: 120, timeWindow: "1 minute" });
  app.post("/v1/sessions/heartbeat", { bodyLimit: 512 }, async (req, reply) => {
    const body = req.body;
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.getPrototypeOf(body) !== Object.prototype ||
      Reflect.ownKeys(body).length !== 2
    ) {
      return reply.code(400).send({ error: "invalid_session" });
    }
    const descriptors = Object.getOwnPropertyDescriptors(body);
    const installationId = descriptors.installationId?.value;
    const sessionId = descriptors.sessionId?.value;
    const origin = req.headers.origin;
    if (
      !descriptors.installationId?.enumerable ||
      !("value" in descriptors.installationId) ||
      !descriptors.sessionId?.enumerable ||
      !("value" in descriptors.sessionId) ||
      typeof origin !== "string" ||
      !origins.includes(origin) ||
      !heartbeatInstallation ||
      installationId !== heartbeatInstallation
    ) {
      return reply.code(400).send({ error: "invalid_session" });
    }
    let client: PoolClient | undefined;
    try {
      if (scope) {
        client = await db.connect();
        await client.query("BEGIN");
        if (!(await current(client))) {
          await client.query("ROLLBACK");
          return reply.code(403).send({ error: "outside_lab" });
        }
      }
      const sessionHash = await refreshSessionLink(
        client ?? db,
        installationId,
        origin,
        sessionId,
        scope,
      );
      if (client) await client.query(sessionHash ? "COMMIT" : "ROLLBACK");
      if (!sessionHash) return reply.code(404).send({ error: "unavailable" });
      return reply.code(204).send();
    } catch {
      if (client) await client.query("ROLLBACK").catch(() => undefined);
      return reply.code(503).send({ error: "unavailable" });
    } finally {
      client?.release();
    }
  });
  app.get("/live", async () => ({ live: true }));
  let pending: Promise<void> | undefined;
  app.get("/ready", async (_, reply) => {
    try {
      if (scope?.checkReady) {
        pending ??= scope.checkReady().finally(() => {
          pending = undefined;
        });
        await pending;
      } else await db.query("SELECT 1 FROM observations, jobs LIMIT 0");
      if (!(await current(db))) return reply.code(503).send({ ready: false });
      return { ready: true };
    } catch {
      return reply.code(503).send({ ready: false });
    }
  });
  const receive: RouteHandlerMethod = async (req, reply) => {
    let event;
    try {
      event = parseObservation(req.body);
    } catch {
      return reply.code(400).send({ error: "invalid_event" });
    }
    if (
      (event.artifactVersion === "1.2.0" &&
        (!scope ||
          event.context !== "https" ||
          req.url !== EVENTS_PATH ||
          event.sessionId !== undefined ||
          event.observedAt !== undefined)) ||
      (event.pagePath && !allow) ||
      (allow && !allow(event, req.headers.origin))
    )
      return reply.code(403).send({ error: "outside_lab" });
    if (event.sessionId && req.headers.origin !== event.origin)
      return reply.code(403).send({ error: "outside_lab" });

    let client: PoolClient | undefined;
    try {
      client = await db.connect();
      await client.query("BEGIN");
      if (!(await current(client))) {
        await client.query("ROLLBACK");
        return reply.code(403).send({ error: "outside_lab" });
      }
      if (!event.sessionId) await cleanupExpiredSessionLinks(client, scope);

      let sessionHash: string | null = null;
      if (event.sessionId && event.origin) {
        sessionHash = await refreshSessionLink(
          client,
          event.installationId,
          event.origin,
          event.sessionId,
          scope,
        );
        if (!sessionHash) {
          await client.query("ROLLBACK");
          return reply.code(400).send({ error: "invalid_event" });
        }
      }

      const storedEvent = { ...event };
      delete storedEvent.sessionId;
      const values = [
        event.installationId,
        event.source,
        event.eventId,
        storedEvent,
        sessionHash,
      ];
      const insert = await client.query(
        `INSERT INTO public.observations(installation_id,source,event_id,payload,session_hash)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (installation_id,source,event_id) DO NOTHING`,
        values,
      );
      if (!insert.rowCount) {
        const match = await client.query(
          `SELECT 1 FROM public.observations WHERE installation_id=$1 AND source=$2
           AND event_id=$3 AND payload=$4::jsonb AND session_hash IS NOT DISTINCT FROM $5`,
          values,
        );
        if (!match.rowCount) {
          await client.query("ROLLBACK");
          return reply.code(409).send({ error: "event_conflict" });
        }
      }
      // A retransmission acknowledges the stored event without extending its session.
      await client.query(
        !insert.rowCount && event.sessionId ? "ROLLBACK" : "COMMIT",
      );
      return reply.code(202).send({ accepted: true });
    } catch (error) {
      if (client) await client.query("ROLLBACK").catch(() => undefined);
      if ((error as { code?: string }).code === "23503")
        return reply.code(400).send({ error: "invalid_event" });
      return reply.code(503).send({ error: "unavailable" });
    } finally {
      client?.release();
    }
  };
  for (const path of EVENT_PATHS) app.post(path, receive);
  if (registerAssets) await registerAssets(app);
  return app;
}
