import { randomBytes, timingSafeEqual } from "node:crypto";

type Session = Readonly<{ id: string; csrf: string; expiresAt: number }>;

export function createAdminSessions({
  ttlMs = 30 * 60_000,
  maxSessions = 16,
  now = Date.now,
} = {}) {
  if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0)
    throw new RangeError("ttlMs inválido");
  if (!Number.isSafeInteger(maxSessions) || maxSessions <= 0)
    throw new RangeError("maxSessions inválido");

  const sessions = new Map<string, Session>();

  function get(id: string | undefined) {
    if (!id) return undefined;
    const session = sessions.get(id);
    if (session && now() >= session.expiresAt) {
      sessions.delete(id);
      return undefined;
    }
    return session;
  }

  return {
    create() {
      const time = now();
      for (const [id, session] of sessions) {
        if (time >= session.expiresAt) sessions.delete(id);
      }
      if (sessions.size >= maxSessions) return undefined;

      const session = Object.freeze({
        id: randomBytes(32).toString("base64url"),
        csrf: randomBytes(32).toString("base64url"),
        expiresAt: time + ttlMs,
      });
      sessions.set(session.id, session);
      return session;
    },
    get,
    verifyCsrf(id: string | undefined, token: unknown) {
      const session = get(id);
      if (
        !session ||
        typeof token !== "string" ||
        token.length !== session.csrf.length
      )
        return false;
      const provided = Buffer.from(token);
      const expected = Buffer.from(session.csrf);
      return (
        provided.length === expected.length &&
        timingSafeEqual(provided, expected)
      );
    },
    revoke(id: string) {
      return sessions.delete(id);
    },
  };
}
