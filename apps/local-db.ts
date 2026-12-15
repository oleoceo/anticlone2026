import { Pool } from "pg";
export function localDatabase() {
  const match =
    /^postgresql:\/\/([a-z_][a-z0-9_]{0,62}):([A-Za-z0-9_-]+)@127\.0\.0\.1:([1-9][0-9]{0,4})\/([a-z_][a-z0-9_]{0,62})$/.exec(
      process.env.DATABASE_URL ?? "",
    );
  if (!match || Number(match[3]) > 65535) throw Error();
  return new Pool({
    host: "127.0.0.1",
    user: match[1],
    password: match[2],
    port: Number(match[3]),
    database: match[4],
    connectionTimeoutMillis: 2000,
    statement_timeout: 5000,
  });
}
