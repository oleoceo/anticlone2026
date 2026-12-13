import { describe, expect, it } from "vitest";
import { createAdminSessions } from "../../apps/admin/sessions.js";

describe("T4 — sessões administrativas locais", () => {
  it("isola instâncias e vincula cada CSRF à própria sessão", () => {
    const sessions = createAdminSessions();
    const a = sessions.create()!;
    const b = sessions.create()!;
    const tokens = [a.id, a.csrf, b.id, b.csrf];
    expect(new Set(tokens).size).toBe(4);
    for (const token of tokens) expect(token).toMatch(/^[\w-]{43}$/);
    expect(createAdminSessions().get(a.id)).toBeUndefined();
    expect(sessions.verifyCsrf(a.id, a.csrf)).toBe(true);
    expect(sessions.verifyCsrf(undefined, a.csrf)).toBe(false);
    expect(sessions.verifyCsrf(a.csrf, a.csrf)).toBe(false);
    for (const token of [
      undefined,
      [],
      "",
      a.id,
      b.csrf,
      a.csrf + "x",
      "é".repeat(43),
    ])
      expect(sessions.verifyCsrf(a.id, token)).toBe(false);
  });

  it("expira no prazo original mesmo com atividade", () => {
    let time = 100;
    const sessions = createAdminSessions({ ttlMs: 10, now: () => time });
    const session = sessions.create()!;
    expect(session.expiresAt).toBe(110);
    time = 109;
    expect(sessions.get(session.id)).toEqual(session);
    expect(sessions.verifyCsrf(session.id, session.csrf)).toBe(true);
    time = 110;
    expect(sessions.verifyCsrf(session.id, session.csrf)).toBe(false);
    expect(sessions.get(session.id)).toBeUndefined();
  });

  it("preserva sessões ativas no limite e libera vagas por expiração ou revogação", () => {
    let time = 0;
    const sessions = createAdminSessions({
      ttlMs: 10,
      maxSessions: 2,
      now: () => time,
    });
    const a = sessions.create()!;
    time = 1;
    const b = sessions.create()!;
    expect(sessions.create()).toBeUndefined();
    expect(sessions.get(a.id)).toEqual(a);
    time = 10;
    const c = sessions.create()!;
    expect(sessions.get(a.id)).toBeUndefined();
    expect(sessions.revoke(b.id)).toBe(true);
    expect(sessions.get(b.id)).toBeUndefined();
    expect(sessions.verifyCsrf(b.id, b.csrf)).toBe(false);
    expect(sessions.get(c.id)).toEqual(c);
    expect(sessions.create()).toBeDefined();
  });

  it.each([0, -1, 1.5, NaN, Infinity])(
    "recusa limite ou duração inválidos (%s)",
    (value) => {
      expect(() => createAdminSessions({ ttlMs: value })).toThrow(RangeError);
      expect(() => createAdminSessions({ maxSessions: value })).toThrow(
        RangeError,
      );
    },
  );
});
