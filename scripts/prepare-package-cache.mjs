// Only committed ancestor lockfiles. Never run npm in a historical checkout.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function artifacts(lock) {
  if (lock.lockfileVersion !== 3 || !lock.packages?.[""])
    throw Error("Lockfile incompatível");
  const result = [];
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (path === "") continue;
    const name = path.split("node_modules/").at(-1);
    const { version, resolved, integrity } = entry;
    if (
      !/^(?:@[a-z0-9_-][\w.-]*\/)?[a-z0-9_-][\w.-]*$/i.test(name) ||
      !/^\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/.test(version) ||
      resolved !==
        `https://registry.npmjs.org/${name}/-/${name.split("/").at(-1)}-${version}.tgz` ||
      !/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity)
    )
      throw Error("Origem ou integridade não autorizada no lockfile");
    // Skip only optional binaries explicitly built for other platforms.
    if (
      entry.optional &&
      [
        ["os", process.platform],
        ["cpu", process.arch],
      ].some(([key, value]) =>
        entry[key]?.every(
          (item) => !item.startsWith("!") && item !== value && item !== "any",
        ),
      )
    )
      continue;
    result.push({ resolved, integrity });
  }
  return result;
}

export async function download({ resolved, integrity }, request = fetch) {
  const response = await request(resolved, {
    redirect: "error",
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw Error(`Falha no registro npm: ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (
    "sha512-" + createHash("sha512").update(bytes).digest("base64") !==
    integrity
  )
    throw Error("Integridade SHA-512 divergente");
  return bytes;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [, , directory, ...revisions] = process.argv;
  if (!directory || !revisions.length)
    throw Error("Informe cache novo e revisões");
  const cache = resolve(directory);
  const pending = new Map();
  for (const sha of new Set(revisions)) {
    if (!/^[0-9a-f]{40}$/.test(sha)) throw Error("SHA inválido");
    execFileSync("git", ["merge-base", "--is-ancestor", sha, "HEAD"]);
    const lock = JSON.parse(
      execFileSync("git", ["show", sha + ":package-lock.json"]),
    );
    for (const artifact of artifacts(lock)) {
      const previous = pending.get(artifact.resolved);
      if (previous && previous.integrity !== artifact.integrity)
        throw Error("Integridade conflitante entre revisões");
      pending.set(artifact.resolved, artifact);
    }
  }
  mkdirSync(cache, { mode: 0o700 });
  const queue = [...pending.values()];
  while (queue.length) {
    const files = await Promise.all(
      queue.splice(0, 12).map(async (artifact, index) => {
        const file = `./artifact-${index}.tgz`;
        writeFileSync(resolve(cache, file), await download(artifact), {
          flag: "wx",
          mode: 0o600,
        });
        return file;
      }),
    );
    // Import verified local tarballs by digest, with no network or project config.
    execFileSync(
      "npm",
      [
        "cache",
        "add",
        "--offline",
        "--ignore-scripts",
        "--cache",
        cache,
        ...files,
      ],
      {
        cwd: cache,
        env: {
          PATH: process.env.PATH,
          HOME: cache,
          npm_config_update_notifier: "false",
        },
      },
    );
    for (const file of files) unlinkSync(resolve(cache, file));
  }
  console.error(`Cache isolado: ${pending.size} artefatos verificados.`);
}
