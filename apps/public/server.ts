import { Pool } from "pg";
import { createApp } from "./app.js";
if (!process.env.DATABASE_URL) throw Error("DATABASE_URL required");
const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 3000,
  statement_timeout: 5000,
});
db.on("error", () => console.error("database connection lost"));
const app = await createApp(db, [
  "http://127.0.0.1:4330",
  "http://127.0.0.1:4331",
]);
app.addHook("onClose", () => db.end());
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => void app.close());
await app.listen({ host: "127.0.0.1", port: 4310 });
