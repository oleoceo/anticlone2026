import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { test, expect } from "vitest";

test("T5 • ingestão e fila só iniciam com vínculo ativo e origens conferidas", async () => {
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const project = randomUUID(),
    installation = randomUUID();
  const original = "http://127.0.0.1:32041",
    copy = "http://127.0.0.1:32042";
  const binding = { project, installation, original, copy };
  function check(valid: boolean, value: object | undefined) {
    for (const [entry, vars] of [
      [
        "public/ingestion",
        {
          INGESTION_INSTALLATION_ID: installation,
          INGESTION_COPY_ORIGIN: copy,
        },
      ],
      [
        "worker/start",
        {
          WORKER_INSTALLATION_ID: installation,
          WORKER_COPY_ORIGIN: copy,
          WORKER_SMTP_PORT: "32043",
        },
      ],
    ] as const) {
      const result = spawnSync(
        process.execPath,
        ["dist/apps/" + entry + ".js", "--check-config"],
        {
          env: {
            DATABASE_URL: process.env.DATABASE_URL,
            ...vars,
            SERVICE_BINDING: JSON.stringify(value),
          },
          encoding: "utf8",
          timeout: 5000,
          killSignal: "SIGKILL",
        },
      );
      expect(result.status, entry).toBe(valid ? 0 : 1);
      expect(result.stdout.trim()).toBe(valid ? "OK" : "");
      expect(result.stderr.trim()).toBe(
        valid
          ? ""
          : entry === "worker/start"
            ? "Fila local indisponível."
            : "Ingestão local indisponível.",
      );
    }
  }
  try {
    await db.query("INSERT INTO projects(id,original_origin) VALUES ($1,$2)", [
      project,
      original,
    ]);
    check(false, binding);
    await db.query("INSERT INTO installations(id,project_id) VALUES($1,$2)", [
      installation,
      project,
    ]);
    check(false, undefined);
    check(false, { ...binding, other: 1 });
    check(false, { ...binding, project: randomUUID() });
    check(false, { ...binding, original: "http://127.0.0.1:32044" });
    check(false, { ...binding, copy: "http://127.0.0.1:32044" });
    check(true, binding);
    await db.query("UPDATE projects SET archived=true WHERE id=$1", [project]);
    check(false, binding);
  } finally {
    try {
      await db.query("DELETE FROM installations WHERE id=$1", [installation]);
      await db.query("DELETE FROM projects WHERE id=$1", [project]);
    } finally {
      await db.end();
    }
  }
}, 30000);
