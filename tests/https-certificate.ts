import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export async function certificate(dir: string, names: string[]) {
  await writeFile(
    join(dir, "fixture.cnf"),
    "[req]\ndistinguished_name=dn\n[dn]\nCN=Common Name\n",
  );
  execFileSync(
    "openssl",
    [
      "req",
      "-config",
      "fixture.cnf",
      "-x509",
      "-newkey",
      "ec",
      "-pkeyopt",
      "ec_paramgen_curve:prime256v1",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=" + names[0],
      "-addext",
      "subjectAltName=" + names.map((host) => "DNS:" + host).join(","),
      "-addext",
      "basicConstraints=critical,CA:TRUE",
      "-keyout",
      "key.pem",
      "-out",
      "cert.pem",
    ],
    { cwd: dir, stdio: "ignore", timeout: 5000 },
  );
  return readFile(join(dir, "cert.pem"));
}
