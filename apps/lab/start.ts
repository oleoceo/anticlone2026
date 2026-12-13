import { Pool } from "pg";
import { lab } from "./index.js";
if (!process.env.DATABASE_URL) throw Error("use npm run preview:start");
const db = new Pool({ connectionString: process.env.DATABASE_URL });
db.on("error", () => console.error("Conexão indisponível"));
const local = await lab(db, true);
let closing = false;
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    closing = true;
  });
console.log("Laboratório:", local.urls.join(" "));
while (!closing) {
  try {
    await local.drain();
  } catch {
    console.error("Falha no processamento local");
  }
  await new Promise((resolve) => setTimeout(resolve, 600));
}
await local.close();
await db.end();
