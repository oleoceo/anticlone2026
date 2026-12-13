import { listAlerts } from "../apps/admin/alerts.js";
import { createServer, type AddressInfo } from "node:net";
import { expect, test } from "vitest";
import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { lab } from "../apps/lab/index.js";
import { deliverOne, processOne } from "../apps/worker/index.js";

test("T2 T3 • original, cópia, fontes independentes e alerta SMTP único", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const l = await lab(db);
  const [original, copy] = l.urls;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const stats = () => fetch(original + "/stats").then((r) => r.json());
    async function visit(url: string, runtime: number, legacy: number) {
      await page.goto(url);
      await expect.poll(stats).toMatchObject({ runtime, legacy });
      expect(await page.locator("section a").getAttribute("href")).toBe(
        "/checkout",
      );
    }
    for (const part of ["bootstrap", "legacy"]) {
      const alias = await fetch(original + "/" + part + ".js");
      const pinned = await fetch(original + "/assets/" + part + "/v1.1.0.js");
      expect([alias.status, pinned.status]).toEqual([200, 200]);
      expect(await alias.text()).toBe(await pinned.text());
      expect(
        (await fetch(original + "/assets/" + part + "/v0.0.0.js")).status,
      ).toBe(404);
    }
    const forged = await fetch(l.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: copy },
      body: JSON.stringify({
        schemaVersion: 1,
        source: "legacy",
        context: "http",
        origin: copy,
        eventId: crypto.randomUUID(),
        installationId: l.id,
        artifactVersion: "1.0.0",
      }),
    });
    expect(forged.status).toBe(403);
    const diagnostic = () => fetch(copy + "/diagnostic").then((r) => r.json());
    await visit(original, 1, 1);
    expect(await l.drain()).toBe(false);
    expect(await stats()).toMatchObject({ incidents: 0, emails: 0 });
    expect((await diagnostic()).incidents).toEqual([]);
    await visit(copy + "/?mode=legacy", 1, 2);
    await Promise.all([l.drain(), l.drain()]);
    expect(await stats()).toMatchObject({ incidents: 1, emails: 1 });
    expect(l.messages[0]).toMatch(/Content-Transfer-Encoding: base64/i);
    const body = Buffer.from(
      l.messages[0].split("\r\n\r\n")[1],
      "base64",
    ).toString("utf8");
    const {
      rows: [evidence],
    } = await db.query(
      "SELECT e.incident_id, o.payload->>'observedAt' AS observed FROM incident_evidence e JOIN observations o USING(installation_id,source,event_id) WHERE e.installation_id=$1",
      [l.id],
    );
    for (const field of [
      "Laboratório AntiClone",
      original,
      "127.0.0.1",
      evidence.incident_id,
      new Date(evidence.observed).toISOString(),
    ])
      expect(body).toContain(field);
    await db.query("UPDATE outbox SET sent_at=NULL WHERE installation_id=$1", [
      l.id,
    ]);
    await l.drain();
    expect(
      (
        await db.query("SELECT sent_at FROM outbox WHERE installation_id=$1", [
          l.id,
        ])
      ).rows[0].sent_at,
    ).toBeTruthy();
    await visit(copy + "/?mode=runtime", 2, 2);
    await visit(copy + "/?mode=reverse", 3, 3);
    await Promise.all([l.drain(), l.drain()]);
    expect(l.messages).toHaveLength(1);
    expect(l.messages[0]).toContain("owner@example.test");
    const batch = await Promise.all(
      Array.from({ length: 100 }, (_, n) =>
        fetch(l.endpoint, {
          method: "POST",
          headers: { Origin: copy, "Content-Type": "application/json" },
          body: JSON.stringify({
            schemaVersion: 1,
            source: n % 2 ? "runtime" : "legacy",
            context: "http",
            origin: copy,
            eventId: crypto.randomUUID(),
            installationId: l.id,
            artifactVersion: "1.0.0",
          }),
        }),
      ),
    );
    expect(batch.every((r) => r.status === 202)).toBe(true);
    await Promise.all([l.drain(), l.drain()]);
    const result = await diagnostic();
    expect(result.incidents).toHaveLength(1);
    expect(result.incidents[0]).toMatchObject({
      legacy: 52,
      runtime: 52,
      delivery: "Entregue localmente",
    });
    expect(result.sources).toMatchObject([
      { source: "legacy", total: 52 },
      { source: "runtime", total: 52 },
    ]);
    await expect
      .poll(() => page.locator("#incidents").textContent(), { timeout: 6500 })
      .toContain("Runtime 52 · Legacy 52");
    await page.route(l.endpoint, (route) => route.abort());
    await page.goto(copy);
    await page.locator("section a").click();
    expect(page.url()).toBe(copy + "/checkout");
    expect(errors).toEqual([]);
    expect(await processOne(db, l.id, copy)).toBe(false);
    expect(await stats()).toEqual({
      runtime: 53,
      legacy: 53,
      incidents: 1,
      emails: 1,
    });
    // Restart a consumer on new connections after closure and replay the entire queue.
    await db.query("UPDATE incidents SET closed_at=now() WHERE project_id=$1", [
      l.project,
    ]);
    await db.query(
      "UPDATE jobs SET status='pending' WHERE installation_id=$1",
      [l.id],
    );
    const restarted = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
      const run = async () => {
        while (await processOne(restarted, l.id, copy)) {
          /* drain */
        }
      };
      await Promise.all([run(), run()]);
    } finally {
      await restarted.end();
    }
    expect((await diagnostic()).incidents).toMatchObject([
      {
        id: result.incidents[0].id,
        closed_at: expect.any(String),
        legacy: 52,
        runtime: 52,
      },
    ]);
    expect(await l.drain()).toBe(false);
    expect((await stats()).incidents).toBe(1);
    await page.unroute(l.endpoint);
    await visit(copy + "/?mode=legacy", 53, 54);
    expect(await processOne(db, l.id, copy)).toBe(true);
    const reject = createServer((socket) => socket.end("421 unavailable\r\n"));
    await new Promise<void>((resolve) =>
      reject.listen(0, "127.0.0.1", resolve),
    );
    try {
      await expect(
        deliverOne(db, l.id, (reject.address() as AddressInfo).port),
      ).rejects.toThrow();
    } finally {
      reject.close();
    }
    expect(await l.drain()).toBe(false);
    expect((await diagnostic()).incidents[0].delivery).toBe(
      "Rejeição temporária",
    );
    expect((await listAlerts(db, l.project))?.[0]?.failure).toEqual({
      kind: "rejected",
      stage: "greeting",
      smtpCode: 421,
      permanence: "temporary",
    });
    expect(l.messages).toHaveLength(1);
    const foreignProject = crypto.randomUUID(),
      foreignIncident = crypto.randomUUID();
    await db.query("INSERT INTO projects VALUES($1,'https://synthetic.test')", [
      foreignProject,
    ]);
    await db.query(
      "INSERT INTO incidents(id,project_id,hostname) VALUES($1,$2,'copy.test')",
      [foreignIncident, foreignProject],
    );
    await expect(
      db.query(
        "INSERT INTO incident_evidence(project_id,incident_id,installation_id,source,event_id) SELECT $1,$2,installation_id,source,event_id FROM observations WHERE installation_id=$3 AND payload->>'origin'=$4 LIMIT 1",
        [foreignProject, foreignIncident, l.id, original],
      ),
    ).rejects.toMatchObject({ code: "23503" });
    await db.query(
      "DELETE FROM observations WHERE installation_id=$1 AND source='legacy'",
      [l.id],
    );
    expect((await diagnostic()).incidents).toMatchObject([
      { runtime: 0, legacy: 0, delivery: "Rejeição temporária" },
      { runtime: 52, legacy: 0 },
    ]);
  } finally {
    await browser.close();
    await l.close();
    await db.end();
  }
}, 30000);

test("T3 • horário mais antigo entre evidências disponíveis no envio SMTP", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const l = await lab(db);
  try {
    for (const timestamps of [
      ["2026-02-02T00:00:00Z", "2026-01-01T00:00:00Z", "inválida"],
      [null, "inválida"],
    ]) {
      const incident = crypto.randomUUID();
      await db.query(
        "INSERT INTO incidents(id,project_id,hostname,opened_at,closed_at) VALUES($1,$2,'127.0.0.1','2026-02-02','2026-02-03')",
        [incident, l.project],
      );
      for (const observedAt of timestamps) {
        await db.query(
          `WITH obs AS (
INSERT INTO observations(installation_id,source,event_id,payload) VALUES($1,'legacy',gen_random_uuid(),$2)
RETURNING installation_id,source,event_id)
INSERT INTO incident_evidence SELECT $3,$4,installation_id,source,event_id FROM obs`,
          [l.id, observedAt ? { observedAt } : {}, l.project, incident],
        );
      }
      await db.query(
        "INSERT INTO outbox(incident_id,installation_id) VALUES($1,$2)",
        [incident, l.id],
      );
      expect(await l.drain()).toBe(true);
      const text = Buffer.from(
        l.messages.at(-1)!.split("\r\n\r\n")[1],
        "base64",
      ).toString();
      expect(text).toContain(
        "Primeira observação: " +
          (timestamps[0] ? "2026-01-01T00:00:00.000Z" : "indisponível"),
      );
    }
  } finally {
    await l.close();
    await db.end();
  }
});
