import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
for (const [part, hash] of Object.entries({
  bootstrap: "8d05120ce2d83d6663fafdd35f1825b59b775b96168ded916adb08500786c926",
  legacy: "ce9121127a8665e5829dd4253f1e78a37e79a32fa2299c6d9371a79c39912de6",
})) {
  const bytes = await readFile("releases/browser/v1.0.0/" + part + ".js");
  if (createHash("sha256").update(bytes).digest("hex") !== hash)
    throw Error("Hash v1.0.0 inválido em " + part);
  await writeFile("dist/browser/" + part + "/v1.0.0.js", bytes);
}
