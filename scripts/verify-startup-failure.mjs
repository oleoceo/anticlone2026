import { spawnSync } from "node:child_process";
import { lstatSync, writeFileSync } from "node:fs";

const keyPath = ".local/admin.key";
const expected = Buffer.from("Falha na inicialização do laboratório.\n");

try {
  if (process.cwd() !== "/app" || !process.env.DATABASE_URL) {
    throw new Error();
  }

  if (!["configured", "unconfigured"].includes(process.argv[2]))
    throw new Error();

  // A própria inicialização deve remover a chave anterior, mesmo na falha.
  writeFileSync(keyPath, "chave-sintetica-t6", { flag: "wx", mode: 0o600 });
  if (process.argv[2] === "unconfigured") delete process.env.DATABASE_URL;
  const child = spawnSync(process.execPath, ["dist/apps/lab/start.js"], {
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 12_000,
    killSignal: "SIGKILL",
  });
  const residual = lstatSync(keyPath, { throwIfNoEntry: false });
  if (
    child.error ||
    child.signal !== null ||
    child.status !== 1 ||
    child.stdout.length !== 0 ||
    !child.stderr.equals(expected) ||
    residual !== undefined
  ) {
    throw new Error();
  }
} catch {
  // Não propagar mensagens, buffers ou detalhes do ambiente do filho.
  console.error("Falha ao verificar a recusa de inicialização do laboratório.");
  process.exitCode = 1;
}
