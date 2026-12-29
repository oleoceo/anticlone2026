import type { LocalScope } from "../public/session-links.js";
import { checkBinding } from "../shared/service-binding.js";
import {
  readPlan,
  savePlan,
  PlanConflict,
  InvalidHttpsPlan,
} from "./https-plan.js";
import type { LoginCheck } from "./credentials.js";
import { localPreview } from "../../packages/policies/checkout.js";
import { diagnosePolicy, type LabEvaluator } from "./policy-diagnostic.js";
import { readCtaDiscovery } from "./cta-discovery.js";
import { listPageCtas, savePageCta, CtaConflictError } from "./page-ctas.js";
import {
  readProjectPolicies,
  saveRedirect,
  saveProjectPolicies,
  PolicyConflictError,
} from "./project-policies.js";
import {
  readProjectPercentages,
  saveProjectPercentages,
  PercentageConflictError,
} from "./project-percentages.js";
import { deletePage } from "./delete-page.js";
import { deleteProject } from "./delete-project.js";
import type { createKitReader } from "../lab/kit.js";
import { listInstallationContexts } from "./installation-contexts.js";
import { getQueueHealth } from "./queue-health.js";
import {
  validNotificationQuery,
  listNotifications,
} from "./notification-history.js";
import { parseIncidentQuery, listIncidentCenter } from "./incident-center.js";
import { parseOverviewDomain } from "./overview-domain.js";
import { parseOverviewPeriod } from "./overview-period.js";
import {
  getEndpointSelection,
  listEndpointHistory,
  saveEndpointSelection,
  EndpointConflictError,
} from "./endpoint-selection.js";
import { versionReport } from "./version-report.js";
import {
  getDistribution,
  listDistributionHistory,
  setDistribution,
  DistributionConflictError,
} from "./distribution.js";
import { installationActivity, projectActivity } from "./inactivity.js";
import { listAuthorizations } from "./origin-access.js";
import {
  listAuthorizedPaths,
  addAuthorizedPath,
  removeAuthorizedPath,
} from "./authorized-paths.js";
import { listOrigins, addOrigin, removeOrigin } from "./origins.js";
import {
  createPage,
  listPages,
  editPage,
  setPageArchived,
  setPagePaused,
  PageConflictError,
} from "./pages.js";
import { setArchived } from "./archive.js";
import { overview } from "./overview.js";
import { recipient } from "../lab/smtp.js";
import { listAlerts } from "./alerts.js";
import { inspectEndpoints } from "../lab/endpoints.js";
import {
  createInstallation,
  InstallationConflictError,
  verifyInstallation,
} from "./installations.js";
import { projectSummary } from "./summary.js";
import {
  incidentDetails,
  listIncidents,
  parseEvidenceCursor,
} from "./incidents.js";
import type { Pool } from "pg";
import { readFile } from "node:fs/promises";
import {
  createProject,
  listProjects,
  updateProject,
  ProjectConflictError,
} from "./projects.js";
import { projectDetails } from "./details.js";
import Fastify from "fastify";
import type { HomologationOrigins } from "../shared/https-destination.js";
import { randomBytes, timingSafeEqual } from "node:crypto";
import rateLimit from "@fastify/rate-limit";
import { createAdminSessions } from "./sessions.js";

// Local, synthetic data only. No shared cookies with the 127.0.0.1 lab.
export async function startAdmin(
  db: Pool,
  report: (() => Promise<unknown>) | null,
  port = 0,
  now = Date.now,
  testNotification?: () => Promise<{ receivedAt: string }>,
  labInstallation?: string,
  kit?: ReturnType<typeof createKitReader>,
  evaluator?: LabEvaluator,
  loginCheck?: LoginCheck,
  checkReady?: () => Promise<void>,
  homologation?: HomologationOrigins,
  binding?: LocalScope,
) {
  const app = Fastify({ forceCloseConnections: true, bodyLimit: 1024 });
  const sessions = createAdminSessions({ now });
  let scenarios = new WeakMap<
    object,
    {
      path: string;
      source: string;
      ticket: string;
      expires: number;
      page: string | null;
      conversion: string | null;
    }
  >();
  const key = randomBytes(32).toString("base64url");
  const cookie = loginCheck
    ? report
      ? "__Host-anticlone-preview-login"
      : "__Host-anticlone-admin-login"
    : report
      ? "__Host-anticlone"
      : "__Host-anticlone-private";
  const attributes = "; Path=/; HttpOnly; Secure; SameSite=Strict";

  let authority = "";
  await app.register(rateLimit, { global: false });
  app.addHook("onRequest", async (req, reply) => {
    reply
      .header("Cache-Control", "no-store")
      .header(
        "Content-Security-Policy",
        "default-src 'none'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; script-src 'self'; style-src 'self'",
      );
    if (
      !authority ||
      req.headers.host !== authority ||
      (req.method === "POST" && req.headers.origin !== "http://" + authority)
    )
      return reply.code(403).send();
  });
  if (report === null && checkReady) {
    let pending: Promise<void> | undefined;
    app.get("/live", async () => ({ ok: true }));
    app.get("/ready", async (_req, reply) => {
      try {
        pending ??= checkReady().finally(() => {
          pending = undefined;
        });
        await pending;
        return { ok: true };
      } catch {
        return reply.code(503).send({ ok: false });
      }
    });
  }
  const extract = (header?: string) =>
    header
      ?.split(/;\s*/)
      .find((c) => c.startsWith(cookie + "="))
      ?.slice(cookie.length + 1);
  app.post(
    "/session",
    { config: { rateLimit: { max: 8, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const input = (req.body as { key?: unknown } | null)?.key;
      if (
        loginCheck
          ? !(await loginCheck(req.body))
          : typeof input !== "string" ||
            Buffer.byteLength(input) !== key.length ||
            !timingSafeEqual(Buffer.from(input), Buffer.from(key))
      )
        return reply.code(401).send();
      const previous = extract(req.headers.cookie);
      if (previous) sessions.revoke(previous);
      const session = sessions.create();
      if (!session) return reply.code(429).send();
      return reply
        .header("Set-Cookie", cookie + "=" + session.id + attributes)
        .code(204)
        .send();
    },
  );
  app.get("/report", async (req, reply) => {
    const session = sessions.get(extract(req.headers.cookie));
    if (!session) return reply.code(401).send();
    const homologationBinding =
      binding &&
      homologation &&
      binding.original === homologation.original &&
      binding.copy === homologation.copy
        ? await checkBinding(db, binding).then(
            () => binding,
            () => undefined,
          )
        : undefined;
    const data = report ? await report() : null;
    const remainingMs = session.expiresAt - now();
    if (remainingMs <= 0 || sessions.get(session.id) !== session)
      return reply.code(401).send();
    return {
      remainingMs,
      labInstallation,
      homologationBinding,
      homologationOriginal: homologation?.original,
      recipient: report ? recipient : undefined,
      csrf: session.csrf,
      data,
    };
  });
  app.post("/logout", async (req, reply) => {
    const id = extract(req.headers.cookie);
    if (!id || !sessions.get(id)) return reply.code(401).send();
    if (!sessions.verifyCsrf(id, req.headers["x-csrf-token"]))
      return reply.code(403).send();
    sessions.revoke(id);
    return reply
      .header("Set-Cookie", cookie + "=; Max-Age=0" + attributes)
      .code(204)
      .send();
  });
  app.register(async (privateApi) => {
    privateApi.addHook("onRequest", async (req, reply) => {
      const id = extract(req.headers.cookie);
      if (!sessions.get(id)) return reply.code(401).send();
      if (!report && req.routeOptions.url?.startsWith("/lab/"))
        return reply.code(404).send();
      if (
        req.method === "POST" &&
        !sessions.verifyCsrf(id, req.headers["x-csrf-token"])
      )
        return reply.code(403).send();
    });
    privateApi.addHook("onSend", async (req, reply, payload) => {
      if (
        req.method === "POST" &&
        req.routeOptions.url?.startsWith("/projects") &&
        reply.statusCode < 300
      )
        scenarios = new WeakMap();
      return payload;
    });
    privateApi.post("/lab/policy-evaluation", async (req, reply) => {
      const generation = scenarios;
      const owner = sessions.get(extract(req.headers.cookie));
      if (!owner) return reply.code(401).send();
      generation.delete(owner);
      if (Object.keys(req.query as object).length)
        return reply.code(400).send();
      if (!evaluator || evaluator.id !== labInstallation)
        return reply.code(404).send();
      const result = await diagnosePolicy(db, evaluator, req.body);
      if (result === undefined) return reply.code(400).send();
      const session = sessions.get(extract(req.headers.cookie));
      if (!session) return reply.code(401).send();
      scenarios.delete(session);
      if (!result) return reply.code(404).send();
      if (generation !== scenarios) return reply.code(409).send();
      const page = localPreview(result.preview.page, "page");
      const conversion = localPreview(result.preview.conversion, "conversion");
      if (!page && !conversion) return { ...result, scenario: null };
      const ticket = randomBytes(24).toString("hex");
      const { path, source } = req.body as { path: string; source: string };
      scenarios.set(session, {
        path,
        source,
        ticket,
        expires: now() + 30000,
        page,
        conversion,
      });
      return { ...result, scenario: ticket };
    });
    privateApi.get<{ Params: { ticket: string } }>(
      "/lab/scenario/:ticket",
      { exposeHeadRoute: false },
      async (req, reply) => {
        reply.header("Referrer-Policy", "no-referrer");
        const session = sessions.get(extract(req.headers.cookie));
        if (!session) return reply.code(401).send();
        const scenario = scenarios.get(session);
        if (
          !scenario ||
          scenario.ticket !== req.params.ticket ||
          Object.keys(req.query as object).length ||
          scenario.expires <= now()
        )
          return reply
            .code(410)
            .type("text/plain")
            .send("Cenário indisponível. Volte ao painel e avalie novamente.");
        scenario.ticket = "";
        const target = evaluator?.startTrial({
          path: scenario.path,
          source: scenario.source,
          page: scenario.page,
          conversion: scenario.conversion,
          active: () =>
            scenarios.get(session) === scenario &&
            sessions.get(session.id) === session &&
            now() < scenario.expires,
        });
        if (!target) return reply.code(410).send();
        return reply.redirect(target, 303);
      },
    );
    privateApi.post(
      "/lab/notifications/test",
      {
        config: {
          rateLimit: { max: 3, timeWindow: "1 minute", hook: "preHandler" },
        },
      },
      async (req, reply) => {
        if (req.body !== undefined || Object.keys(req.query as object).length)
          return reply.code(400).send();
        if (!testNotification) return reply.code(503).send();
        try {
          return await testNotification();
        } catch {
          return reply.code(503).send();
        }
      },
    );
    privateApi.post(
      "/lab/endpoints",
      { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
      async (req, reply) => {
        if (req.body !== undefined || Object.keys(req.query as object).length)
          return reply.code(400).send();
        return inspectEndpoints();
      },
    );
    privateApi.get<{ Querystring: Record<string, unknown> }>(
      "/lab/queue-health",
      async (req, reply) => {
        if (Object.keys(req.query).length) return reply.code(400).send();
        return getQueueHealth(db);
      },
    );
    privateApi.get<{ Querystring: Record<string, unknown> }>(
      "/notifications",
      async (req, reply) => {
        if (!validNotificationQuery(req.query)) return reply.code(400).send();
        return listNotifications(db, req.query);
      },
    );
    privateApi.get<{
      Querystring: {
        domain?: string;
        days?: string;
        project?: string;
        from?: string;
        to?: string;
      };
    }>("/overview", async (req, reply) => {
      const { domain: rawDomain, ...filters } = req.query;
      const domain = parseOverviewDomain(rawDomain);
      if (domain === null) return reply.code(400).send();
      const period = parseOverviewPeriod(filters);
      if (period === null) return reply.code(400).send();
      const result = await overview(
        db,
        req.query.project ?? null,
        period,
        domain,
      );
      if (!result) return reply.code(404).send();
      return result;
    });
    privateApi.get<{ Params: { id: string } }>(
      "/projects/:id/pages",
      async (req, reply) => {
        const pages = await listPages(db, req.params.id);
        if (!pages) return reply.code(404).send();
        return pages;
      },
    );
    privateApi.post<{ Params: { id: string } }>(
      "/projects/:id/pages",
      { bodyLimit: 4096 },
      async (req, reply) => {
        try {
          const page = await createPage(db, req.params.id, req.body);
          if (!page) return reply.code(404).send();
          return page;
        } catch (error) {
          if (error instanceof TypeError) return reply.code(400).send();
          throw error;
        }
      },
    );
    type CtaTarget = { Params: { id: string; pageId: string } };
    const ctaRoute = "/projects/:id/pages/:pageId/ctas";
    privateApi.get<CtaTarget>(ctaRoute + "/discovery", async (req, reply) => {
      if (Object.keys(req.query as object).length)
        return reply.code(400).send();
      return (
        (await readCtaDiscovery(db, req.params.id, req.params.pageId)) ??
        reply.code(404).send()
      );
    });
    privateApi.get<CtaTarget>(ctaRoute, async (req, reply) => {
      if (Object.keys(req.query as object).length)
        return reply.code(400).send();
      return (
        (await listPageCtas(db, req.params.id, req.params.pageId)) ??
        reply.code(404).send()
      );
    });
    privateApi.post<CtaTarget>(
      ctaRoute,
      { bodyLimit: 2048 },
      async (req, reply) => {
        if (Object.keys(req.query as object).length)
          return reply.code(400).send();
        try {
          return (
            (await savePageCta(
              db,
              req.params.id,
              req.params.pageId,
              req.body,
            )) ?? reply.code(404).send()
          );
        } catch (error) {
          if (error instanceof CtaConflictError) return reply.code(409).send();
          if (error instanceof TypeError) return reply.code(400).send();
          throw error;
        }
      },
    );
    for (const [action, update] of [
      ["edit", editPage],
      ["archive", setPageArchived],
      ["pause", setPagePaused],
    ] as const) {
      privateApi.post<{ Params: { id: string; pageId: string } }>(
        "/projects/:id/pages/:pageId/" + action,
        { bodyLimit: 4096 },
        async (req, reply) => {
          try {
            if (action === "pause" && Object.keys(req.query as object).length)
              return reply.code(400).send();
            const result = await update(
              db,
              req.params.id,
              req.params.pageId,
              req.body,
            );
            if (!result) return reply.code(404).send();
            return result;
          } catch (error) {
            if (error instanceof TypeError) return reply.code(400).send();
            if (error instanceof PageConflictError)
              return reply.code(409).send();
            throw error;
          }
        },
      );
    }
    privateApi.get<{ Params: { id: string } }>(
      "/projects/:id/authorizations",
      async (req, reply) => {
        const rules = await listAuthorizations(db, req.params.id);
        return rules ?? reply.code(404).send();
      },
    );
    for (const [endpoint, list, add, remove] of [
      ["origins", listOrigins, addOrigin, removeOrigin],
      [
        "authorized-paths",
        listAuthorizedPaths,
        addAuthorizedPath,
        removeAuthorizedPath,
      ],
    ] as const) {
      privateApi.get<{ Params: { id: string } }>(
        "/projects/:id/" + endpoint,
        async (req, reply) => {
          const rows = await list(db, req.params.id);
          return rows ?? reply.code(404).send();
        },
      );
      privateApi.post<{ Params: { id: string } }>(
        "/projects/:id/" + endpoint,
        { bodyLimit: 1024 },
        async (req, reply) => {
          try {
            return (
              (await add(db, req.params.id, req.body)) ?? reply.code(404).send()
            );
          } catch (error) {
            if (error instanceof TypeError) return reply.code(400).send();
            throw error;
          }
        },
      );
      privateApi.post<{ Params: { id: string; originId: string } }>(
        "/projects/:id/" + endpoint + "/:originId/remove",
        { bodyLimit: 1024 },
        async (req, reply) => {
          const removed = await remove(db, req.params.id, req.params.originId);
          return reply.code(removed ? 204 : 404).send();
        },
      );
    }
    const route = "/projects/:id/installations/:installation/distribution";
    type Target = { Params: { id: string; installation: string } };
    privateApi.get<Target & { Querystring: Record<string, unknown> }>(
      "/projects/:id/installations/:installation/kit",
      { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
      async (req, reply) => {
        if (Object.keys(req.query).length) return reply.code(400).send();
        const { id, installation } = req.params;
        if (!kit || installation !== labInstallation)
          return reply.code(404).send();
        try {
          return (await kit(id, installation)) ?? reply.code(404).send();
        } catch {
          return reply.code(503).send();
        }
      },
    );
    privateApi.get<Target>(route + "/history", async (req, reply) => {
      const { id, installation } = req.params;
      if (installation !== labInstallation) return reply.code(404).send();
      return (
        (await listDistributionHistory(db, id, installation)) ??
        reply.code(404).send()
      );
    });
    privateApi.get<Target>(route + "/report", async (req, reply) => {
      const { id, installation } = req.params;
      if (installation !== labInstallation) return reply.code(404).send();
      return (
        (await versionReport(db, id, installation)) ?? reply.code(404).send()
      );
    });
    privateApi.get<Target>(route, async (req, reply) => {
      const { id, installation } = req.params;
      if (installation !== labInstallation) return reply.code(404).send();
      return (
        (await getDistribution(db, id, installation)) ?? reply.code(404).send()
      );
    });
    privateApi.post<Target>(route, async (req, reply) => {
      const { id, installation } = req.params;
      if (installation !== labInstallation) return reply.code(404).send();
      try {
        return (
          (await setDistribution(db, id, installation, req.body)) ??
          reply.code(404).send()
        );
      } catch (error) {
        if (error instanceof TypeError) return reply.code(400).send();
        if (error instanceof DistributionConflictError)
          return reply.code(409).send();
        throw error;
      }
    });
    const endpoints = "/projects/:id/installations/:installation/endpoints";
    const httpsPlan = endpoints + "/https-plan";
    privateApi.get<Target>(httpsPlan, async (req, reply) => {
      if (Object.keys(req.query as object).length)
        return reply.code(400).send();
      return (
        (await readPlan(db, req.params.id, req.params.installation)) ??
        reply.code(404).send()
      );
    });
    privateApi.post<Target>(
      httpsPlan,
      { bodyLimit: 2048 },
      async (req, reply) => {
        if (Object.keys(req.query as object).length)
          return reply
            .code(400)
            .send({ error: "invalid_https_plan", field: "plan" });
        try {
          return (
            (await savePlan(
              db,
              req.params.id,
              req.params.installation,
              req.body,
            )) ?? reply.code(404).send()
          );
        } catch (error) {
          if (error instanceof PlanConflict) return reply.code(409).send();
          if (error instanceof InvalidHttpsPlan)
            return reply
              .code(400)
              .send({ error: "invalid_https_plan", field: error.field });
          throw error;
        }
      },
    );
    privateApi.get<Target>(endpoints, async (req, reply) => {
      const { id, installation } = req.params;
      if (installation !== labInstallation) return reply.code(404).send();
      return (
        (await getEndpointSelection(db, id, installation)) ??
        reply.code(404).send()
      );
    });
    privateApi.get<Target>(endpoints + "/history", async (req, reply) => {
      const { id, installation } = req.params;
      if (installation !== labInstallation) return reply.code(404).send();
      return (
        (await listEndpointHistory(db, id, installation)) ??
        reply.code(404).send()
      );
    });
    privateApi.post<Target>(endpoints, async (req, reply) => {
      const { id, installation } = req.params;
      if (installation !== labInstallation) return reply.code(404).send();
      try {
        return (
          (await saveEndpointSelection(db, id, installation, req.body)) ??
          reply.code(404).send()
        );
      } catch (error) {
        if (error instanceof TypeError) return reply.code(400).send();
        if (error instanceof EndpointConflictError)
          return reply.code(409).send();
        throw error;
      }
    });
    privateApi.get("/projects", () => listProjects(db));
    privateApi.get<{ Params: { id: string } }>(
      "/projects/:id",
      async (req, reply) => {
        const details = await projectDetails(db, req.params.id);
        if (!details) return reply.code(404).send();
        return details;
      },
    );
    privateApi.get<{ Params: { id: string } }>(
      "/projects/:id/alerts",
      async (req, reply) => {
        const result = await listAlerts(db, req.params.id);
        if (!result) return reply.code(404).send();
        return result;
      },
    );
    privateApi.get("/incidents", async (req, reply) => {
      const filters = parseIncidentQuery(req.query, true);
      if (!filters) return reply.code(400).send();
      return listIncidentCenter(db, filters);
    });
    privateApi.get<{ Params: { id: string } }>(
      "/projects/:id/incidents",
      async (req, reply) => {
        const filters = parseIncidentQuery(req.query);
        if (!filters) return reply.code(400).send();
        const result = await listIncidents(db, req.params.id, filters);
        if (!result) return reply.code(404).send();
        return result;
      },
    );
    privateApi.get<{ Params: { id: string; incident: string } }>(
      "/projects/:id/incidents/:incident",
      async (req, reply) => {
        const { cursor, ...extra } = req.query as Record<string, unknown>;
        if (
          Object.keys(extra).length ||
          (cursor !== undefined &&
            (typeof cursor !== "string" ||
              !parseEvidenceCursor(cursor, req.params.id, req.params.incident)))
        )
          return reply.code(400).send();
        const result = await incidentDetails(
          db,
          req.params.id,
          req.params.incident,
          cursor,
        );
        if (!result) return reply.code(404).send();
        return result;
      },
    );
    privateApi.get<{
      Params: { id: string };
      Querystring: { from: string; to: string };
    }>("/projects/:id/summary", async (req, reply) => {
      const result = await projectSummary(
        db,
        req.params.id,
        req.query.from,
        req.query.to,
      );
      if (!result)
        return reply.code(400).send({ error: "invalid_range_or_project" });
      return result;
    });
    privateApi.post<{ Params: { id: string } }>(
      "/projects/:id/installations",
      async (req, reply) => {
        try {
          const result = await createInstallation(
            db,
            req.params.id,
            req.body,
            homologation?.original,
          );
          if (!result) return reply.code(404).send();
          return reply.code(201).send(result);
        } catch (error) {
          if (error instanceof InstallationConflictError)
            return reply.code(409).send({ error: "request_conflict" });
          if (error instanceof TypeError)
            return reply.code(400).send({ error: "invalid_installation" });
          throw error;
        }
      },
    );
    privateApi.get<{
      Params: { id: string; installation: string };
      Querystring: Record<string, unknown>;
    }>(
      "/projects/:id/installations/:installation/contexts",
      async (req, reply) => {
        if (Object.keys(req.query).length) return reply.code(400).send();
        const { id, installation } = req.params;
        return (
          (await listInstallationContexts(db, id, installation)) ??
          reply.code(404).send()
        );
      },
    );
    for (const route of [
      "/projects/:id/installations/activity",
      "/projects/:id/installations/:installation/activity",
    ]) {
      privateApi.get<{
        Params: { id: string; installation?: string };
        Querystring: Record<string, unknown>;
      }>(route, async (req, reply) => {
        const { hours } = req.query;
        if (
          Object.keys(req.query).length !== 1 ||
          typeof hours !== "string" ||
          !["1", "24", "168"].includes(hours)
        )
          return reply.code(400).send();
        const activity =
          req.params.installation === undefined
            ? await projectActivity(db, req.params.id, Number(hours))
            : await installationActivity(
                db,
                req.params.id,
                req.params.installation,
                Number(hours),
              );
        return activity ?? reply.code(404).send();
      });
    }
    privateApi.get<{ Params: { id: string; installation: string } }>(
      "/projects/:id/installations/:installation",
      async (req, reply) => {
        const result = await verifyInstallation(
          db,
          req.params.id,
          req.params.installation,
          homologation,
        );
        if (!result) return reply.code(404).send();
        return result;
      },
    );
    privateApi.get<{ Params: { id: string } }>(
      "/projects/:id/percentages",
      async (req, reply) => {
        if (Object.keys(req.query as object).length)
          return reply.code(400).send();
        const result = await readProjectPercentages(db, req.params.id);
        return result ?? reply.code(404).send();
      },
    );
    privateApi.post<{ Params: { id: string } }>(
      "/projects/:id/percentages",
      { bodyLimit: 1024 },
      async (req, reply) => {
        if (Object.keys(req.query as object).length)
          return reply.code(400).send();
        try {
          const result = await saveProjectPercentages(
            db,
            req.params.id,
            req.body,
          );
          return result ?? reply.code(404).send();
        } catch (err) {
          if (err instanceof PercentageConflictError)
            return reply.code(409).send();
          if (err instanceof TypeError) return reply.code(400).send();
          throw err;
        }
      },
    );
    privateApi.get<{ Params: { id: string } }>(
      "/projects/:id/policies",
      async (req, reply) => {
        if (Object.keys(req.query as object).length)
          return reply.code(400).send();
        const result = await readProjectPolicies(db, req.params.id);
        return result ?? reply.code(404).send();
      },
    );
    privateApi.post<{ Params: { id: string } }>(
      "/projects/:id/redirect",
      { bodyLimit: 1024 },
      async (req, reply) => {
        if (Object.keys(req.query as object).length)
          return reply.code(400).send();
        try {
          const result = await saveRedirect(db, req.params.id, req.body);
          return result ?? reply.code(404).send();
        } catch (err) {
          if (
            err instanceof PolicyConflictError ||
            err instanceof PercentageConflictError
          )
            return reply.code(409).send();
          if (err instanceof TypeError) return reply.code(400).send();
          throw err;
        }
      },
    );
    privateApi.post<{ Params: { id: string } }>(
      "/projects/:id/policies",
      { bodyLimit: 1024 },
      async (req, reply) => {
        if (Object.keys(req.query as object).length)
          return reply.code(400).send();
        try {
          const result = await saveProjectPolicies(db, req.params.id, req.body);
          return result ?? reply.code(404).send();
        } catch (err) {
          if (err instanceof PolicyConflictError) return reply.code(409).send();
          if (err instanceof TypeError) return reply.code(400).send();
          throw err;
        }
      },
    );
    privateApi.post<{ Params: { id: string } }>(
      "/projects/:id/archive",
      async (req, reply) => {
        try {
          const result = await setArchived(db, req.params.id, req.body);
          if (!result) return reply.code(404).send();
          return result;
        } catch (err) {
          if (err instanceof ProjectConflictError)
            return reply.code(409).send();
          if (err instanceof TypeError) return reply.code(400).send();
          throw err;
        }
      },
    );
    privateApi.post<{ Params: { id: string; pageId: string } }>(
      "/projects/:id/pages/:pageId/delete",
      async (req, reply) => {
        try {
          if (!labInstallation) return reply.code(404).send();
          if (Object.keys(req.query as object).length)
            return reply.code(400).send();
          const result = await deletePage(
            db,
            req.params.id,
            req.params.pageId,
            req.body,
            labInstallation,
          );
          if (!result) return reply.code(404).send();
          return reply.code(204).send();
        } catch (err) {
          if (err instanceof ProjectConflictError)
            return reply.code(409).send();
          if (err instanceof TypeError) return reply.code(400).send();
          throw err;
        }
      },
    );
    privateApi.post<{ Params: { id: string } }>(
      "/projects/:id/delete",
      async (req, reply) => {
        try {
          if (!labInstallation) return reply.code(404).send();
          if (Object.keys(req.query as object).length)
            return reply.code(400).send();
          const result = await deleteProject(
            db,
            req.params.id,
            req.body,
            labInstallation,
          );
          if (!result) return reply.code(404).send();
          return reply.code(204).send();
        } catch (err) {
          if (err instanceof ProjectConflictError)
            return reply.code(409).send();
          if (err instanceof TypeError) return reply.code(400).send();
          throw err;
        }
      },
    );
    privateApi.post<{ Params: { id: string } }>(
      "/projects/:id/edit",
      { bodyLimit: 8192 },
      async (req, reply) => {
        try {
          const result = await updateProject(db, req.params.id, req.body);
          if (!result) return reply.code(404).send();
          return result;
        } catch (err) {
          if (err instanceof ProjectConflictError)
            return reply.code(409).send();
          if (err instanceof TypeError) return reply.code(400).send();
          throw err;
        }
      },
    );
    privateApi.post("/projects", { bodyLimit: 8192 }, async (req, reply) => {
      try {
        const project = await createProject(
          db,
          req.body,
          homologation?.original,
        );
        return reply.code(201).send(project);
      } catch (err) {
        if (err instanceof TypeError)
          return reply.code(400).send({ error: "invalid_project" });
        throw err;
      }
    });
  });
  for (const [file, mime] of [
    ["index.html", "text/html"],
    ["admin.js", "text/javascript"],
    ["admin.css", "text/css"],
  ]) {
    const bytes = await readFile("dist/web/" + file);
    const asset =
      file === "index.html" && loginCheck
        ? bytes.toString().replace("<body>", '<body data-login="password">')
        : bytes;
    app.get(file === "index.html" ? "/" : "/" + file, async (_, reply) =>
      reply.type(mime).send(asset),
    );
  }
  const address = await app.listen({ host: "127.0.0.1", port });
  authority = "localhost:" + new URL(address).port;
  return { app, key, url: "http://" + authority };
}
