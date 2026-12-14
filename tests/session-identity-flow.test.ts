import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { lab } from "../apps/lab/index.js";
import { closeResources } from "./close-resources.js";

test("T5 • Runtime e Legacy compartilham sessão entre páginas e abas até 24h sem atividade", async () => {
  if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [() => db.end()];
  try {
    const local = await lab(db);
    cleanup.unshift(() => local.close());
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());
    const context = await browser.newContext({
      viewport: { width: 360, height: 740 },
    });
    const time = new Date("2025-01-01T00:00:00.000Z");
    const first = await context.newPage();
    await first.clock.install({ time });
    const key = "anticlone.session.v1." + local.id.toLowerCase();
    async function open(page: typeof first, path: string) {
      const expected = (await events()).length / 2 + 1;
      await page.goto(local.urls[0] + path);
      await expect
        .poll(
          async () => {
            const stored = await events();
            return {
              runtime: stored.filter((row) => row.source === "runtime").length,
              legacy: stored.filter((row) => row.source === "legacy").length,
            };
          },
          { timeout: 5000 },
        )
        .toEqual({ runtime: expected, legacy: expected });
    }
    async function events() {
      return (
        await db.query<{
          source: string;
          session_hash: string | null;
          payload: Record<string, unknown>;
        }>(
          "SELECT source,session_hash,payload FROM observations WHERE installation_id=$1 ORDER BY received_at,source,event_id",
          [local.id],
        )
      ).rows;
    }

    await open(first, "/");
    const firstId = await first.evaluate(
      (storageKey) => JSON.parse(localStorage.getItem(storageKey)!).id,
      key,
    );
    expect(firstId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(await events()).toHaveLength(2);

    await open(first, "/vendas");
    const secondId = await first.evaluate(
      (storageKey) => JSON.parse(localStorage.getItem(storageKey)!).id,
      key,
    );
    expect(secondId).toBe(firstId);
    expect(await events()).toHaveLength(4);

    const secondTab = await context.newPage();
    await secondTab.clock.install({ time });
    await open(secondTab, "/");
    const tabId = await secondTab.evaluate(
      (storageKey) => JSON.parse(localStorage.getItem(storageKey)!).id,
      key,
    );
    expect(tabId).toBe(firstId);
    const beforeHeartbeat = await db.query<{ expires_at: Date }>(
      "SELECT expires_at FROM active_session_links WHERE installation_id=$1",
      [local.id],
    );
    expect(beforeHeartbeat.rows).toHaveLength(1);

    await secondTab.clock.fastForward(16 * 60 * 1000);
    const [heartbeat] = await Promise.all([
      secondTab.waitForResponse((response) =>
        response.url().endsWith("/v1/sessions/heartbeat"),
      ),
      secondTab.evaluate(() =>
        window.dispatchEvent(new PointerEvent("pointerdown")),
      ),
    ]);
    expect(heartbeat.status()).toBe(204);
    const afterHeartbeat = await db.query<{ expires_at: Date }>(
      "SELECT expires_at FROM active_session_links WHERE installation_id=$1",
      [local.id],
    );
    expect(afterHeartbeat.rows[0].expires_at.getTime()).toBeGreaterThan(
      beforeHeartbeat.rows[0].expires_at.getTime(),
    );

    await db.query(
      "UPDATE active_session_links SET expires_at=statement_timestamp()-interval '1 second' WHERE installation_id=$1",
      [local.id],
    );
    await secondTab.clock.fastForward(24 * 60 * 60 * 1000 + 1);
    const [renewed] = await Promise.all([
      secondTab.waitForResponse((response) =>
        response.url().endsWith("/v1/sessions/heartbeat"),
      ),
      secondTab.evaluate(() =>
        window.dispatchEvent(new PointerEvent("pointerdown")),
      ),
    ]);
    expect(renewed.status()).toBe(204);
    const newId = await secondTab.evaluate(
      (storageKey) => JSON.parse(localStorage.getItem(storageKey)!).id,
      key,
    );
    expect(newId).not.toBe(firstId);
    await first.waitForFunction(
      (args) => JSON.parse(localStorage.getItem(args.key)!).id === args.id,
      { key, id: newId },
    );

    const saved = await events();
    expect(saved).toHaveLength(6);
    expect(saved.every((event) => event.session_hash === null)).toBe(true);
    const payloadText = JSON.stringify(saved.map((event) => event.payload));
    expect(payloadText).not.toContain(firstId);
    expect(payloadText).not.toContain(newId);
  } finally {
    await closeResources(cleanup);
  }
}, 30000);
