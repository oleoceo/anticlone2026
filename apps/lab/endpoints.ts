import { createHash } from "node:crypto";

export const version = "1.1.0" as const;
const origins = ["http://127.0.0.1:4330", "http://127.0.0.1:4331"] as const;

async function inspectRoute(url: string) {
  const unavailable = { url, available: false, sha256: null };
  try {
    const response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(2000),
    });
    if (response.status !== 200) {
      await response.body?.cancel();
      return unavailable;
    }
    if (!response.body) return unavailable;
    const hash = createHash("sha256");
    const reader = response.body.getReader();
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1024 * 1024) {
        await reader.cancel();
        return unavailable;
      }
      hash.update(value);
    }
    if (!size) return unavailable;
    const sha256 = hash.digest("hex");
    return { url, available: true, sha256 };
  } catch {
    return unavailable;
  }
}

async function inspectComponent(component: "bootstrap" | "legacy") {
  const routes = await Promise.all(
    origins.map(async (origin) => {
      const [alias, versioned] = await Promise.all([
        inspectRoute(`${origin}/${component}.js`),
        inspectRoute(`${origin}/assets/${component}/v${version}.js`),
      ]);
      const equal = alias.available && alias.sha256 === versioned.sha256;
      return { origin, alias, versioned, equal };
    }),
  );
  const available = routes.every(
    (r) => r.alias.available && r.versioned.available,
  );
  const equal = routes.every(
    (r) => r.equal && r.alias.sha256 === routes[0].alias.sha256,
  );
  return { component, routes, available, equal };
}

export async function inspectEndpoints() {
  const components = await Promise.all([
    inspectComponent("bootstrap"),
    inspectComponent("legacy"),
  ]);
  return { version, components };
}
