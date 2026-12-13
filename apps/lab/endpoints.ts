import { readFile } from "node:fs/promises";
import { evaluateIntegrity } from "./integrity.js";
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

async function inspectComponent(
  component: "bootstrap" | "legacy",
  manifest: unknown,
) {
  async function inspect(url: string, release: "1.0.0" | "1.1.0") {
    const file = await inspectRoute(url);
    return {
      ...file,
      integrity: evaluateIntegrity(manifest, component, release, file.sha256),
    };
  }
  const routes = await Promise.all(
    origins.map(async (origin) => {
      const [alias, versioned, previous] = await Promise.all([
        inspect(`${origin}/${component}.js`, version),
        inspect(`${origin}/assets/${component}/v${version}.js`, version),
        inspect(`${origin}/assets/${component}/v1.0.0.js`, "1.0.0"),
      ]);
      const equal = alias.available && alias.sha256 === versioned.sha256;
      return { origin, alias, versioned, previous, equal };
    }),
  );
  const available = routes.every(
    (r) => r.alias.available && r.versioned.available,
  );
  const equal = routes.every(
    (r) => r.equal && r.alias.sha256 === routes[0].alias.sha256,
  );
  const verified = routes.every((r) =>
    [r.alias, r.versioned, r.previous].every(
      (file) => file.integrity.status === "verified",
    ),
  );
  return { component, routes, available, equal, verified };
}

export async function inspectEndpoints() {
  let manifest: unknown = null;
  try {
    manifest = JSON.parse(
      await readFile("dist/browser/integrity.json", "utf8"),
    );
  } catch {
    /* Still report availability without a build reference. */
  }
  const components = await Promise.all([
    inspectComponent("bootstrap", manifest),
    inspectComponent("legacy", manifest),
  ]);
  return { version, components };
}
