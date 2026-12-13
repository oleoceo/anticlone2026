const DAY_MS = 24 * 60 * 60 * 1000;
const WRITE_INTERVAL_MS = 60 * 1000;
const REGISTRY = Symbol.for("anticlone.session.v1");
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type StoredSession = { id: string; lastActivity: number };
type Registry = {
  sessions: Map<string, StoredSession>;
  pending: Map<string, Promise<string | null>>;
  listeners: boolean;
  heartbeats: Map<string, { url: string; lastSent: number }>;
};
type LockManagerLike = {
  request<T>(
    name: string,
    options: { mode: "exclusive" },
    callback: () => Promise<T>,
  ): Promise<T>;
};
type Host = typeof globalThis & {
  [REGISTRY]?: Registry;
  navigator?: Navigator & { locks?: LockManagerLike };
};

function registry(): Registry {
  const host = globalThis as Host;
  return (host[REGISTRY] ??= {
    sessions: new Map(),
    pending: new Map(),
    listeners: false,
    heartbeats: new Map(),
  });
}

function validStored(value: unknown, now: number): value is StoredSession {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    Object.keys(record).length === 2 &&
    typeof record.id === "string" &&
    UUID.test(record.id) &&
    Number.isSafeInteger(record.lastActivity) &&
    (record.lastActivity as number) <= now + 60_000 &&
    now - (record.lastActivity as number) < DAY_MS
  );
}

function read(storageKey: string, now: number): StoredSession | null {
  try {
    const raw = globalThis.localStorage.getItem(storageKey);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    return validStored(value, now) ? value : null;
  } catch {
    return null;
  }
}

function write(storageKey: string, value: StoredSession): boolean {
  try {
    globalThis.localStorage.setItem(storageKey, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function attachListeners(state: Registry) {
  if (state.listeners) return;
  state.listeners = true;
  const refresh = () => {
    const now = Date.now();
    for (const [key, current] of state.sessions) {
      if (now - current.lastActivity < WRITE_INTERVAL_MS) continue;
      void getOrCreateSessionId(
        key.slice("anticlone.session.v1.".length),
        now,
      ).then((id) => {
        const heartbeat = state.heartbeats.get(key);
        if (!id || !heartbeat || now - heartbeat.lastSent < 15 * 60 * 1000)
          return;
        heartbeat.lastSent = now;
        try {
          void globalThis
            .fetch(heartbeat.url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                installationId: key.slice("anticlone.session.v1.".length),
                sessionId: id,
              }),
              credentials: "omit",
              cache: "no-store",
              redirect: "error",
              referrerPolicy: "no-referrer",
            })
            .catch(() => undefined);
        } catch {
          /* Heartbeats never affect page behavior. */
        }
      });
    }
  };
  try {
    globalThis.addEventListener("pointerdown", refresh, { passive: true });
    globalThis.addEventListener("keydown", refresh, { passive: true });
    globalThis.addEventListener("touchstart", refresh, { passive: true });
    globalThis.addEventListener("pageshow", refresh, { passive: true });
    globalThis.addEventListener("storage", (event) => {
      if (!event.key?.startsWith("anticlone.session.v1.") || !event.newValue)
        return;
      try {
        const value: unknown = JSON.parse(event.newValue);
        if (validStored(value, Date.now()))
          state.sessions.set(event.key, value);
      } catch {
        /* Ignore malformed cross-tab storage updates. */
      }
    });
    globalThis.document?.addEventListener("visibilitychange", () => {
      if (globalThis.document.visibilityState === "visible") refresh();
    });
  } catch {
    /* Storage and event APIs may be unavailable in restricted pages. */
  }
}

async function withLock<T>(
  name: string,
  callback: () => Promise<T>,
): Promise<T> {
  const locks = (globalThis as Host).navigator?.locks;
  if (locks) {
    try {
      return await locks.request(name, { mode: "exclusive" }, callback);
    } catch {
      // Restricted contexts can deny access to Web Locks.
    }
  }
  return callback();
}

/**
 * Returns the page's shared 24-hour inactivity identifier when browser storage
 * is available. A memory-only UUID still lets Runtime and Legacy agree on this
 * page when storage is blocked. Null means secure random generation is absent.
 */
export function getOrCreateSessionId(
  installationId: string,
  now = Date.now(),
  heartbeatUrl?: string,
): Promise<string | null> {
  if (
    typeof installationId !== "string" ||
    !/^[0-9a-f-]{36}$/i.test(installationId)
  )
    return Promise.resolve(null);
  const state = registry();
  attachListeners(state);
  const key = "anticlone.session.v1." + installationId.toLowerCase();
  if (heartbeatUrl)
    state.heartbeats.set(key, { url: heartbeatUrl, lastSent: now });
  const pending = state.pending.get(key);
  if (pending) return pending;
  const cached = state.sessions.get(key);
  if (cached && validStored(cached, now)) {
    if (now - cached.lastActivity >= WRITE_INTERVAL_MS) {
      const refreshed = { id: cached.id, lastActivity: now };
      write(key, refreshed);
      state.sessions.set(key, refreshed);
    }
    return Promise.resolve(cached.id);
  }

  const task = withLock(key, async () => {
    const stored = read(key, now);
    if (stored) {
      const refreshed = { id: stored.id, lastActivity: now };
      write(key, refreshed);
      state.sessions.set(key, refreshed);
      return refreshed.id;
    }
    try {
      const id = globalThis.crypto.randomUUID();
      if (!UUID.test(id)) return null;
      const created = { id, lastActivity: now };
      write(key, created);
      state.sessions.set(key, created);
      return id;
    } catch {
      return null;
    }
  }).finally(() => state.pending.delete(key));
  state.pending.set(key, task);
  return task;
}
