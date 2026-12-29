import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { loadBrowserAssets } from "../apps/lab/browser-assets.js";

test("T3 • conjunto validado antes da distribuição, sem releitura de arquivos", async () => {
  const root = await mkdtemp(join(tmpdir(), "browser-assets-"));
  try {
    const manifest: Record<string, Record<string, string>> = {};
    const reference = join(root, "integrity.json");
    for (const part of ["bootstrap", "legacy"]) {
      await mkdir(join(root, part));
      manifest[part] = {};
      for (const release of ["1.0.0", "1.1.0"]) {
        const body = part + release;
        await writeFile(join(root, part, "v" + release + ".js"), body);
        manifest[part][release] = createHash("sha256")
          .update(body)
          .digest("hex");
      }
    }
    await expect(loadBrowserAssets(root)).rejects.toMatchObject({
      code: "ENOENT",
    });
    await writeFile(reference, JSON.stringify(manifest, null, 2) + "\n");
    const read = await loadBrowserAssets(root);
    for (const part of ["bootstrap", "legacy"] as const) {
      for (const release of ["1.0.0", "1.1.0"] as const) {
        const path = join(root, part, "v" + release + ".js");
        const expected = part + release;
        expect(read(part, release).toString()).toBe(expected);
        read(part, release).fill(0);
        await writeFile(path, "divergente");
        await expect(loadBrowserAssets(root)).rejects.toThrow("inconsistente");
        expect(read(part, release).toString()).toBe(expected);
        await writeFile(path, expected);
      }
    }
    const canonical = JSON.stringify(manifest, null, 2) + "\n";
    await writeFile(reference, canonical.replace("{", '{"legacy":null,'));
    await expect(loadBrowserAssets(root)).rejects.toThrow("inconsistente");
    await writeFile(
      reference,
      JSON.stringify({ ...manifest, extra: {} }, null, 2) + "\n",
    );
    await expect(loadBrowserAssets(root)).rejects.toThrow("inconsistente");
    manifest.legacy["1.1.0"] = createHash("sha256").update("").digest("hex");
    await writeFile(reference, JSON.stringify(manifest, null, 2) + "\n");
    const last = join(root, "legacy", "v1.1.0.js");
    await writeFile(last, "");
    await expect(loadBrowserAssets(root)).rejects.toThrow("inconsistente");
    await rm(last);
    await expect(loadBrowserAssets(root)).rejects.toMatchObject({
      code: "ENOENT",
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
