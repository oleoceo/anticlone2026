// T6 only. Use the clean candidate and a private browser context. Never forward
// child output or Playwright call logs, which may contain synthetic credentials.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { lstat } from "node:fs/promises";
import { join } from "node:path";

const entry = "dist/apps/admin/start.js";
const cookieName = "__Host-anticlone-admin-login";
const secret = () => randomBytes(24).toString("hex");

async function withoutKey(cwd) {
  await assert.rejects(lstat(join(cwd, ".local/private-admin.key")), {
    code: "ENOENT",
  });
}

async function checkStartup(cwd, env, valid) {
  const args = valid ? [entry, "--check-config"] : [entry];
  const result = spawnSync(process.execPath, args, {
    cwd,
    env,
    timeout: 10000,
    killSignal: "SIGKILL",
    encoding: "utf8",
  });
  assert.ifError(result.error);
  assert.equal(result.status, valid ? 0 : 1);
  if (valid) {
    assert.ok(result.stdout.trim() === "OK");
    assert.equal(result.stderr.length, 0);
  } else {
    assert.equal(result.stdout.length, 0);
    assert.ok(
      result.stderr.trim() === "Falha ao iniciar ou encerrar o painel privado.",
    );
  }
  await withoutKey(cwd);
}

async function withAdmin(cwd, env, verify) {
  const child = spawn(process.execPath, [entry], {
    cwd,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 45000,
    killSignal: "SIGKILL",
  });
  const closed = once(child, "close");
  let stderr = false;
  child.stderr.on("data", () => {
    stderr = true;
  });
  try {
    const [line] = await Promise.race([
      once(child.stdout, "data", { signal: AbortSignal.timeout(10000) }),
      closed.then(() => {
        throw Error("Painel indisponível");
      }),
    ]);
    const url = line.toString().trim();
    assert.ok(/^http:\/\/localhost:[1-9][0-9]{0,4}$/.test(url));
    await withoutKey(cwd);
    await verify(url);
    await withoutKey(cwd);
  } finally {
    const stopping = child.kill("SIGTERM");
    const timer = setTimeout(() => child.kill("SIGKILL"), 5000);
    try {
      const [status] = await closed;
      assert.ok(stopping);
      assert.equal(status, 0);
      assert.equal(stderr, false);
    } finally {
      clearTimeout(timer);
      await withoutKey(cwd);
    }
  }
}

export async function checkAdminAccount({ cwd, connectionString, browser }) {
  if (
    !cwd ||
    !/^postgresql:\/\/t_admin:[A-Za-z0-9_-]+@127\.0\.0\.1:[1-9][0-9]{0,4}\/services_check$/.test(
      connectionString,
    )
  )
    throw Error("Banco administrativo T6 obrigatório.");
  const base = { DATABASE_URL: connectionString, ADMIN_PORT: "0" };
  const username = "t6_" + randomBytes(8).toString("hex");
  const first = secret();
  const account = { ...base, ADMIN_USERNAME: username };
  let stage = "configuração incompleta";
  try {
    await withoutKey(cwd);
    await checkStartup(cwd, account, false);
    await checkStartup(cwd, { ...base, ADMIN_PASSWORD: first }, false);

    // Retain the authenticated cookie across restart, even if the port changes.
    const context = await browser.newContext({
      viewport: { width: 360, height: 740 },
    });
    context.setDefaultTimeout(7000);
    try {
      let cookie;
      for (const password of [first, secret()]) {
        const rotation = password !== first;
        const env = { ...account, ADMIN_PASSWORD: password };
        stage = "pré-instalação";
        await checkStartup(cwd, env, true);
        stage = rotation ? "reinício" : "primeira partida";
        await withAdmin(cwd, env, async (url) => {
          const page = await context.newPage();
          const projects = (token) =>
            page.request.get(url + "/projects", {
              timeout: 7000,
              maxRedirects: 0,
              headers: token ? { Cookie: cookieName + "=" + token } : {},
            });
          const session = async () =>
            (await context.cookies()).find((item) => item.name === cookieName)
              ?.value;
          if (rotation) {
            stage = "invalidação da sessão anterior";
            assert.ok(cookie && (await session()) === cookie);
          }
          assert.equal((await projects(cookie)).status(), 401);
          await page.goto(url);
          const user = page.getByLabel("Usuário", { exact: true });
          await user.waitFor();
          assert.equal(await page.getByLabel("Chave local").count(), 0);
          async function login(value, expected) {
            await user.fill(username);
            await page.getByLabel("Senha", { exact: true }).fill(value);
            const [response] = await Promise.all([
              page.waitForResponse(
                (r) =>
                  r.url() === url + "/session" &&
                  r.request().method() === "POST",
              ),
              page.getByRole("button", { name: "Entrar" }).click(),
            ]);
            assert.equal(response.status(), expected);
          }
          stage = rotation
            ? "recusa da senha anterior"
            : "recusa de senha inválida";
          await login(rotation ? first : secret(), 401);
          await page.getByText("Usuário ou senha inválidos.").waitFor();
          assert.equal((await projects()).status(), 401);

          stage = "acesso ao painel";
          await login(password, 204);
          await page
            .locator("#overview-status")
            .filter({ hasText: "Visão geral atualizada." })
            .waitFor();
          const response = await projects();
          assert.equal(response.status(), 200);
          assert.deepEqual(await response.json(), []);
          const current = await session();
          assert.ok(current && current !== cookie);
          cookie = current;
          assert.equal((await projects(cookie)).status(), 200);
          if (rotation) {
            stage = "saída";
            await page.getByRole("button", { name: "Sair" }).click();
            await user.waitFor();
            assert.equal((await projects()).status(), 401);
            assert.equal((await projects(cookie)).status(), 401);
          }
          await page.close();
        });
      }
    } finally {
      await context.close();
    }
  } catch {
    throw Error("Falha no teste da conta administrativa T6 — " + stage);
  }
}
