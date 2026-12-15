import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import {
  readProjectPercentages,
  saveProjectPercentages,
} from "../apps/admin/project-percentages.js";
import { overview } from "../apps/admin/overview.js";
import { listIncidents } from "../apps/admin/incidents.js";
import { lab } from "../apps/lab/index.js";
import { prepareExample } from "../apps/lab/preview-example.js";
import { closeResources } from "./close-resources.js";

const cases = [
  ["paid", "/", "/checkout", "/checkout/premium"],
  ["organic", "/vendas", "/checkout/basico", "/checkout/basico"],
  ["referral", "/", "/checkout/premium", "/checkout/premium"],
] as const;

for (const [kind, path, source, destination] of cases) {
  test(
    "T5 • visita comum com tráfego " +
      kind +
      " preserva o link a 0% e confirma a oferta a 100%",
    async () => {
      if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
      const db = new Pool({ connectionString: process.env.DATABASE_URL });
      const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
      try {
        const local = await lab(db, false, [{ kind }]);
        cleanup.unshift(() => local.close());
        await prepareExample(db, local);
        const {
          project,
          urls: [original, copy],
        } = local;
        const browser = await chromium.launch();
        cleanup.unshift(() => browser.close());
        const page = await browser.newPage({
          viewport: { width: 360, height: 740 },
        });
        page.setDefaultTimeout(5000);
        // The response can reach Playwright before the document binds its click handler.
        await page.addInitScript(() => {
          const links = HTMLAnchorElement.prototype;
          links.addEventListener = new Proxy(links.addEventListener, {
            apply(register, link, args) {
              const result = Reflect.apply(register, link, args);
              if (args[0] === "click") link.dataset.clickReady = "true";
              return result;
            },
          });
        });
        const documents: string[] = [];
        page.on("request", (r) => {
          if (r.isNavigationRequest()) documents.push(r.url());
        });
        const url = copy + path;
        const accepted = ["runtime", "legacy"].map((source) =>
          page.waitForResponse(
            (r) =>
              r.url() === local.endpoint &&
              r.status() === 202 &&
              r.request().postDataJSON().source === source,
          ),
        );
        await Promise.all([page.goto(url), ...accepted]);
        await local.drain();
        expect(documents).toEqual([url]);

        async function events() {
          return (
            await db.query(
              `SELECT a.category,a.path,a.cta,a.destination,a.percentage,e.kind,e.status
          FROM execution_attempts a JOIN execution_events e USING(attempt_id)
          WHERE a.project_id=$1 ORDER BY a.recorded_at,e.ordinal`,
              [project],
            )
          ).rows;
        }
        // Opposite rates in the other columns expose incorrect category lookups.
        const all = { paid: 100, organic: 100, referral: 100, unknown: 100 };
        const none = { paid: 0, organic: 0, referral: 0, unknown: 0 };
        for (const percentage of [0, 100]) {
          const saved = await readProjectPercentages(db, project);
          const updated = await saveProjectPercentages(db, project, {
            revision: saved!.revision,
            percentages: {
              page: { ...all, [kind]: 0 },
              conversion: { ...(percentage ? none : all), [kind]: percentage },
            },
          });
          documents.length = 0;
          const ready = page.waitForResponse(copy + "/ordinary/prepare");
          await page.goto(url);
          const response = await ready;
          expect(response.status()).toBe(200);
          const allowed = await response.json();
          const decisions = await db.query(
            `SELECT action,category,percentage,selected,eligible FROM execution_attempts
             WHERE project_id=$1 AND path=$2 AND percentage_revision=$3
               AND (action='page' OR (action='conversion' AND cta=$4))
             ORDER BY action`,
            [project, path, updated!.revision, source],
          );
          expect(decisions.rows).toEqual([
            {
              action: "conversion",
              category: kind,
              percentage,
              selected: percentage === 100,
              eligible: percentage === 100,
            },
            {
              action: "page",
              category: kind,
              percentage: 0,
              selected: false,
              eligible: false,
            },
          ]);
          if (percentage === 0) expect(allowed).toEqual([]);
          else {
            expect(allowed).toContain(source);
            expect(allowed).not.toContain("page");
          }
          const target =
            percentage === 0 ? copy + source : original + destination;
          const link = page.locator(
            'a[href="' +
              source +
              '"]' +
              (percentage ? '[data-click-ready="true"]' : ""),
          );
          const [checkout] = await Promise.all([
            page.waitForResponse(
              (r) =>
                r.url() === target &&
                r.request().method() === "GET" &&
                r.request().isNavigationRequest() &&
                r.frame() === page.mainFrame(),
            ),
            link.click(),
          ]);
          expect(checkout.status()).toBe(200);
          await page.waitForURL(target);
          const offerPath = percentage ? destination : source;
          const title =
            offerPath === "/checkout"
              ? "Checkout de teste"
              : offerPath === "/checkout/basico"
                ? "Checkout de teste · Plano Básico"
                : "Checkout de teste · Plano Premium";
          expect(await page.locator("body").innerText()).toBe(title);
          if (percentage === 0) {
            expect(documents).toEqual([url, target]);
            expect(await events()).toEqual([]);
          } else {
            expect(documents).toEqual([url, copy + "/ordinary/start", target]);
            const start = checkout.request().redirectedFrom();
            expect(start?.method()).toBe("POST");
            expect((await start?.response())?.status()).toBe(303);
            const offer = {
              category: kind,
              path,
              cta: source,
              destination,
              percentage,
            };
            await expect.poll(events).toEqual([
              { ...offer, kind: "click", status: null },
              { ...offer, kind: "redirect", status: 303 },
              { ...offer, kind: "destination", status: 200 },
            ]);
          }
          const summary = await overview(db, project, 7);
          expect(summary?.arrivals).toEqual({
            page: 0,
            conversion: percentage === 100 ? 1 : 0,
          });
          const reached = percentage === 100 ? 1 : 0;
          expect(summary?.actionSessions).toEqual({
            page: {
              evaluated: 1,
              eligible: 0,
              selected: 0,
              attempted: 0,
              redirected: 0,
              arrived: 0,
            },
            conversion: {
              evaluated: 1,
              eligible: reached,
              selected: reached,
              attempted: reached,
              redirected: reached,
              arrived: reached,
            },
          });
          expect(summary?.sessionMetrics.mitigationRate).toBeNull();
          expect(
            await listIncidents(db, project, { traffic: kind }),
          ).toHaveLength(1);
          expect(
            await listIncidents(db, project, { traffic: "unknown" }),
          ).toHaveLength(0);
        }
      } finally {
        await closeResources(cleanup);
      }
    },
    20000,
  );
}
