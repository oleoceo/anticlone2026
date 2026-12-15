// T6 only. Use the extracted package, a separate database and no lab processes.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { once } from "node:events";
import { chromium } from "@playwright/test";
import { Pool } from "pg";
const [cwd, container] = process.argv.slice(2);
const connectionString = process.env.DATABASE_URL;
if (
  !/^postgresql:\/\/postgres:[0-9a-f]{40}@127\.0\.0\.1:[0-9]{1,5}\/admin_clean$/.test(
    connectionString,
  ) ||
  !/^[a-f0-9]{64}$/.test(container)
)
  throw Error("Ambiente T6 obrigatório");
const keyPath = join(cwd, ".local/private-admin.key");
const args = ["dist/apps/admin/start.js"];
const options = {
  cwd,
  env: { DATABASE_URL: connectionString, ADMIN_PORT: "0" },
};
function refused() {
  const result = spawnSync(process.execPath, args, {
    ...options,
    timeout: 10000,
    killSignal: "SIGKILL",
  });
  assert.equal(result.status, 1);
  assert.equal(result.stdout.length, 0);
  assert.ok(
    result.stderr.toString() ===
      "Falha ao iniciar ou encerrar o painel privado.\n",
  );
}
assert.equal(
  spawnSync("docker", [
    "exec",
    container,
    "createdb",
    "-U",
    "postgres",
    "admin_clean",
  ]).status,
  0,
);
const db = new Pool({ connectionString });
const browser = await chromium.launch();
try {
  for (let i = 1; i <= 29; i++)
    await db.query(
      await readFile(
        join(cwd, "db", String(i).padStart(3, "0") + ".sql"),
        "utf8",
      ),
    );
  refused();
  await assert.rejects(stat(keyPath), { code: "ENOENT" });
  await db.query(await readFile(join(cwd, "db/030.sql"), "utf8"));
  await db.query(await readFile(join(cwd, "db/031.sql"), "utf8"));
  refused();
  await db.query(await readFile(join(cwd, "db/032.sql"), "utf8"));
  await db.query(
    "ALTER TABLE execution_attempts DROP CONSTRAINT execution_attempts_check1, ADD CONSTRAINT execution_attempts_check1 CHECK (destination LIKE '/pagina/%')",
  );
  refused();
  await db.query(await readFile(join(cwd, "db/030.sql"), "utf8"));
  let oldKey;
  for (const pass of [0, 1]) {
    const child = spawn(process.execPath, args, {
      ...options,
      timeout: 30000,
      killSignal: "SIGKILL",
    });
    const exited = once(child, "exit");
    try {
      const [line] = await Promise.race([
        once(child.stdout, "data"),
        exited.then(() => {
          throw Error("Painel encerrou antes da abertura");
        }),
      ]);
      const url = line.toString().trim();
      assert.match(url, /^http:\/\/localhost:[0-9]+$/);
      const key = await readFile(keyPath, "utf8");
      assert.equal((await stat(keyPath)).mode & 0o777, 0o600);
      assert.ok(key.length > 30 && key !== oldKey);
      oldKey = key;
      if (!pass) {
        refused();
        assert.ok((await readFile(keyPath, "utf8")) === key);
      }
      const page = await browser.newPage({
        viewport: { width: 360, height: 740 },
      });
      page.setDefaultTimeout(5000);
      assert.equal((await page.request.get(url + "/projects")).status(), 401);
      await page.context().addCookies([
        {
          name: "__Host-anticlone",
          value: "preview",
          url: "https://localhost/",
          secure: true,
          httpOnly: true,
          sameSite: "Strict",
        },
      ]);
      async function checkPreview() {
        assert.ok(
          (await page.context().cookies()).some(
            (c) => c.name === "__Host-anticlone" && c.value === "preview",
          ),
        );
      }
      await checkPreview();
      await page.goto(url);
      await page.getByLabel("Chave local").fill(key);
      await page.getByRole("button", { name: "Entrar" }).click();
      await page.getByRole("heading", { name: "Dashboard" }).waitFor();
      const projects = await (await page.request.get(url + "/projects")).json();
      assert.deepEqual(
        projects.map((p) => p.name),
        pass ? ["Cadastro T6"] : [],
      );
      const report = await (await page.request.get(url + "/report")).json();
      assert.equal(report.data, null);
      assert.equal(report.labInstallation, undefined);
      assert.equal(
        (
          await page.request.post(url + "/lab/endpoints", {
            headers: { Origin: url, "X-CSRF-Token": report.csrf },
          })
        ).status(),
        404,
      );
      if (!pass) {
        await page
          .getByRole("button", { name: /Novo projeto/ })
          .first()
          .click();
        await page.locator('[name="name"]').fill("Cadastro T6");
        await page
          .locator('[name="originalOrigin"]')
          .fill("http://127.0.0.1:5010");
        const [saved] = await Promise.all([
          page.waitForResponse(
            (r) =>
              r.url() === url + "/projects" && r.request().method() === "POST",
          ),
          page.getByRole("button", { name: "Cadastrar projeto" }).click(),
        ]);
        assert.ok(saved.ok());
      } else {
        await page.getByRole("button", { name: "Configurações" }).click();
        await page.getByRole("heading", { name: "Configurações" }).waitFor();
        assert.equal(await page.getByText("Diagnóstico da cópia").count(), 0);
      }
      await checkPreview();
      await page.getByRole("button", { name: "Sair" }).click();
      await page.getByLabel("Chave local").waitFor();
      assert.equal((await page.request.get(url + "/projects")).status(), 401);
      await checkPreview();
      await page.close();
      assert.equal(
        (
          await db.query(
            "SELECT FROM installations UNION ALL SELECT FROM observations UNION ALL SELECT FROM policy_history UNION ALL SELECT FROM pages",
          )
        ).rowCount,
        0,
      );
    } finally {
      child.kill("SIGTERM");
      assert.equal((await exited)[0], 0);
      await assert.rejects(stat(keyPath), { code: "ENOENT" });
    }
  }
  console.log("T6 painel privado sem exemplo, cadastro e reinício aprovados.");
} finally {
  await browser.close();
  await db.end();
}
