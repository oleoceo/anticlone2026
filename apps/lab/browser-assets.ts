import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { evaluateIntegrity } from "./integrity.js";

export const browserVersions = ["1.0.0", "1.1.0"] as const;
type Release = (typeof browserVersions)[number];
type Part = "bootstrap" | "legacy";

// Validate the whole set before opening listeners. Every route uses this snapshot.
export async function loadBrowserAssets(root = "dist/browser") {
  const raw = await readFile(join(root, "integrity.json"), "utf8");
  const manifest: unknown = JSON.parse(raw);
  // JSON.parse alone silently accepts duplicate keys.
  if (JSON.stringify(manifest, null, 2) + "\n" !== raw)
    throw Error("Manifesto de navegador inconsistente.");
  const files = new Map<string, Buffer>();
  for (const part of ["bootstrap", "legacy"] as const) {
    for (const release of browserVersions) {
      const bytes = await readFile(join(root, part, "v" + release + ".js"));
      const hash = createHash("sha256").update(bytes).digest("hex");
      if (
        !bytes.length ||
        evaluateIntegrity(manifest, part, release, hash).status !== "verified"
      )
        throw Error("Artefato de navegador inconsistente.");
      files.set(part + "/" + release, bytes);
    }
  }
  return (part: Part, release: Release) => {
    const file = files.get(part + "/" + release);
    if (!file) throw Error("Versão de navegador desconhecida.");
    return Buffer.from(file);
  };
}
