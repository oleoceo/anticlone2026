import { Pool } from "pg";
import { expect, test } from "vitest";
import { startAdmin } from "../apps/admin/server.js";

const ttl = 30 * 60_000;

test.each(["expiração", "revogação"])(
  "T4 • /report não renova a sessão e descarta dados após %s durante a consulta",
  async (reason) => {
    if (!process.env.DATABASE_URL) throw Error("use bash scripts/check.sh");
    const db = new Pool({ connectionString: process.env.DATABASE_URL });
    const start = Date.UTC(2025, 0, 1);
    let now = start;
    let calls = 0;
    let duringReport: (() => Promise<void>) | undefined;
    const data = { sources: [], incidents: [] };
    try {
      const { app, url, key } = await startAdmin(
        db,
        async () => {
          calls++;
          await duringReport?.();
          return data;
        },
        0,
        () => now,
      );
      try {
        const host = new URL(url).host;
        const login = await app.inject({
          method: "POST",
          url: "/session",
          headers: { host, origin: url },
          payload: { key },
        });
        expect(login.statusCode).toBe(204);
        const cookie = login.cookies[0];
        const headers = { host, cookie: cookie.name + "=" + cookie.value };
        const read = () =>
          app.inject({ method: "GET", url: "/report", headers });
        const initial = await read();
        expect(initial.statusCode).toBe(200);
        expect(initial.headers["cache-control"]).toBe("no-store");
        const { csrf } = initial.json<{ csrf: string }>();
        expect(csrf).toBeTruthy();
        expect(initial.json()).toMatchObject({ remainingMs: ttl, data });

        now += 60_000;
        duringReport = async () => {
          now += 123;
        };
        const next = await read();
        expect(next.statusCode).toBe(200);
        expect(next.json()).toMatchObject({
          remainingMs: ttl - 60_123,
          csrf,
          data,
        });

        now = start + ttl - 1;
        duringReport = undefined;
        const last = await read();
        expect(last.statusCode).toBe(200);
        expect(last.json()).toMatchObject({ remainingMs: 1 });

        // A sessão ainda é válida ao entrar no handler. O relatório só
        // termina depois da mudança de relógio ou da resposta ao logout.
        duringReport = async () => {
          if (reason === "expiração") {
            now++;
          } else {
            const logout = await app.inject({
              method: "POST",
              url: "/logout",
              headers: { ...headers, origin: url, "x-csrf-token": csrf },
            });
            expect(logout.statusCode).toBe(204);
          }
        };
        const pending = await read();
        expect(calls).toBe(4);
        expect(pending.statusCode).toBe(401);
        expect(pending.body).toBe("");
        expect(pending.headers["cache-control"]).toBe("no-store");
        const denied = await read();
        expect(denied.statusCode).toBe(401);
        expect(denied.body).toBe("");
        expect(calls).toBe(4);
      } finally {
        await app.close();
      }
    } finally {
      await db.end();
    }
  },
);
