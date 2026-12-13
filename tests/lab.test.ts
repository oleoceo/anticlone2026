import { expect, test } from "vitest";
import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { lab } from "../apps/lab/index.js";
import { processOne } from "../apps/worker/index.js";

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
    await visit(original, 1, 1);
    expect(await l.drain()).toBe(false);
    expect(await stats()).toMatchObject({ incidents: 0, emails: 0 });
    await visit(copy + "/?mode=legacy", 1, 2);
    await Promise.all([l.drain(), l.drain()]);
    expect(await stats()).toMatchObject({ incidents: 1, emails: 1 });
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
  } finally {
    await browser.close();
    await l.close();
    await db.end();
  }
}, 30000);
