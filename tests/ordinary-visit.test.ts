import { createPublicKey, publicEncrypt, randomUUID } from "node:crypto";
import { request } from "node:http";
import { createExecutionStore } from "../apps/lab/execution-store.js";
import { ordinaryDecisions } from "../apps/lab/ordinary-policy.js";
import { Pool } from "pg";
import { expect, test, vi } from "vitest";
import { lab } from "../apps/lab/index.js";
import { prepareExample } from "../apps/lab/preview-example.js";
import { confirmedSession } from "./confirmed-session.js";
import { closeResources } from "./close-resources.js";
import {
  readProjectPolicies,
  saveProjectPolicies,
} from "../apps/admin/project-policies.js";
import {
  readProjectPercentages,
  saveProjectPercentages,
} from "../apps/admin/project-percentages.js";

function http(
  url: string,
  headers: Record<string, string>,
  body?: string,
  signal?: AbortSignal,
) {
  return new Promise<{ status: number; location?: string; cookie: string }>(
    (resolve, reject) => {
      const req = request(
        url,
        { method: body ? "POST" : "GET", headers, signal },
        (res) => {
          res.resume();
          res.on("end", () =>
            resolve({
              status: res.statusCode!,
              location: res.headers.location,
              cookie: res.headers["set-cookie"]?.[0].split(";")[0] ?? "",
            }),
          );
        },
      );
      req.on("error", reject);
      req.end(body);
    },
  );
}

async function setup(
  db: Pool,
  local: Awaited<ReturnType<typeof lab>>,
  example = true,
) {
  if (example) await prepareExample(db, local);
  const {
    scope,
    request: { sessionId },
  } = await confirmedSession(db, local);
  const { copy, original, projectId, installationId } = scope;
  async function document(path = "/vendas", code: string = sessionId) {
    const html = await (await fetch(copy + path)).text();
    const ticket = /ticket="([a-f0-9]{48})"/.exec(html)![1];
    const jwk = JSON.parse(/importKey\("jwk",(\{[^}]+\})/.exec(html)![1]);
    const proof = publicEncrypt(
      {
        key: createPublicKey({ key: jwk, format: "jwk" }),
        oaepHash: "sha256",
        oaepLabel: Buffer.from(ticket),
      },
      Buffer.from(code),
    ).toString("base64");
    const headers = {
      origin: copy,
      referer: copy + path,
      "sec-fetch-site": "same-origin",
    };
    const prepare = (extra = {}, overrides = {}) =>
      fetch(copy + "/ordinary/prepare", {
        method: "POST",
        headers: {
          ...headers,
          "content-type": "application/json",
          ...overrides,
        },
        body: JSON.stringify({ ticket, proof, ...extra }),
      });
    const start = (
      source: string,
      extra = {},
      overrides = {},
      signal?: AbortSignal,
    ) =>
      http(
        copy + "/ordinary/start",
        {
          ...headers,
          "content-type": "application/x-www-form-urlencoded",
          "sec-fetch-mode": "navigate",
          "sec-fetch-dest": "document",
          ...overrides,
        },
        new URLSearchParams({ ticket, source, ...extra }).toString(),
        signal,
      );
    return { prepare, start };
  }
  async function events() {
    return (
      await db.query(
        `SELECT e.kind,e.status FROM execution_events e JOIN execution_attempts a USING(attempt_id)
    WHERE a.installation_id=$1 ORDER BY a.recorded_at,e.ordinal`,
        [installationId],
      )
    ).rows;
  }
  async function expiry() {
    return (
      await db.query(
        "SELECT expires_at::text FROM active_session_links WHERE installation_id=$1",
        [installationId],
      )
    ).rows;
  }
  return {
    document,
    events,
    expiry,
    projectId,
    installationId,
    copy,
    original,
    scope,
    sessionId,
  };
}

type Fixture = Awaited<ReturnType<typeof setup>>;
async function run(
  body: (db: Pool, f: Fixture) => Promise<void>,
  options: { example?: boolean; unavailable?: boolean } = {},
) {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const local = await lab(db, false, options.unavailable ? null : []);
  try {
    await body(db, await setup(db, local, options.example));
  } finally {
    await closeResources([() => local.close(), () => db.end()]);
  }
}

async function pausePage(db: Pool, project: string, paused = true) {
  const rules = (await readProjectPolicies(db, project))!;
  await saveProjectPolicies(db, project, {
    revision: rules.revision,
    policies: {
      ...rules.policies,
      page: { ...rules.policies.page, paused },
    },
  });
}

const activated = { "sec-fetch-user": "?1" };

test("T3 • sessão anterior, origem, rota e formulário fechado, sem confirmação por replay", async () => {
  await run(async (db, f) => {
    await pausePage(db, f.projectId);
    const before = await f.expiry();
    expect(await (await (await f.document("/")).prepare()).json()).toEqual([]);
    expect(
      await (
        await (await f.document("/vendas", randomUUID())).prepare()
      ).json(),
    ).toEqual([]);
    const doc = await f.document();
    expect((await doc.prepare({ decision: true })).status).toBe(400);
    expect((await doc.prepare({}, { origin: f.original })).status).toBe(403);
    expect((await doc.prepare({}, { referer: f.copy + "/" })).status).toBe(403);
    expect(await (await doc.prepare()).json()).toContain("/checkout");
    expect((await doc.prepare()).status).toBe(403);
    expect(
      (
        await doc.start(
          "/checkout",
          { status: "200", kind: "destination" },
          activated,
        )
      ).status,
    ).toBe(400);
    expect((await doc.start("/checkout")).status).toBe(204);
    expect(
      (
        await doc.start(
          "/checkout",
          {},
          { ...activated, referer: f.copy + "/" },
        )
      ).status,
    ).toBe(204);
    const both = await Promise.all([
      doc.start("/checkout", {}, activated),
      doc.start("/checkout", {}, activated),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([204, 303]);
    const sent = both.find((r) => r.status === 303)!;
    expect(sent.location).toBe(f.original + "/checkout/premium");
    expect(sent.cookie.length).toBeGreaterThan(0);
    const headers = {
      "sec-fetch-mode": "navigate",
      "sec-fetch-dest": "document",
      "sec-fetch-site": "same-site",
      referer: f.copy + "/",
      cookie: sent.cookie,
    };
    const attempted = [
      { kind: "click", status: null },
      { kind: "redirect", status: 303 },
    ];
    await expect.poll(f.events).toEqual(attempted);
    await http(f.original + "/checkout/basico", headers);
    await http(sent.location + "?test=1", headers);
    await http(sent.location!, { ...headers, referer: f.original + "/" });
    await http(sent.location!, { ...headers, cookie: "" });
    expect(await f.events()).toEqual(attempted);
    await Promise.all([
      http(sent.location!, headers),
      http(sent.location!, headers),
    ]);
    await expect
      .poll(f.events)
      .toEqual([...attempted, { kind: "destination", status: 200 }]);
    expect((await doc.start("/checkout", {}, activated)).status).toBe(204);
    expect(await f.expiry()).toEqual(before);
    expect(
      (
        await db.query(
          "SELECT count(*)::int n FROM observations WHERE installation_id=$1",
          [f.installationId],
        )
      ).rows[0].n,
    ).toBe(1);
  });
}, 15000);

test("T3 • revisão concorrente de destino impede a saída e o prazo da página vence sob lock", async () => {
  await run(async (db, f) => {
    await pausePage(db, f.projectId);
    const doc = await f.document();
    expect(await (await doc.prepare()).json()).toContain("/checkout");
    const owner = await db.connect();
    try {
      await owner.query("BEGIN");
      await owner.query("SELECT FROM projects WHERE id=$1 FOR UPDATE", [
        f.projectId,
      ]);
      await owner.query(
        `INSERT INTO cta_history(cta_id,name,destination)
        SELECT c.id,'Outro','/checkout/basico' FROM page_ctas c JOIN pages p ON p.id=c.page_id
        WHERE c.project_id=$1 AND p.path='/vendas' AND c.source='/checkout'`,
        [f.projectId],
      );
      const start = doc.start("/checkout", {}, activated);
      const blocked = async () =>
        (
          await owner.query(
            "SELECT EXISTS(SELECT FROM pg_stat_activity WHERE pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS blocked",
          )
        ).rows[0].blocked;
      await expect.poll(blocked).toBe(true);
      await owner.query("COMMIT");
      expect((await start).status).toBe(204);
      expect(await f.events()).toEqual([]);
      await pausePage(db, f.projectId, false);
      const next = await f.document();
      expect(await (await next.prepare()).json()).toContain("page");
      await owner.query("BEGIN");
      await owner.query("SELECT FROM projects WHERE id=$1 FOR UPDATE", [
        f.projectId,
      ]);
      const navigate = next.start("page");
      await expect.poll(blocked).toBe(true);
      expect((await next.start("/checkout", {}, activated)).status).toBe(204);
      await owner.query("SELECT pg_sleep(1.05)");
      await owner.query("COMMIT");
      expect((await navigate).status).toBe(204);
      expect(await f.events()).toEqual([
        { kind: "pageDeadline", status: null },
      ]);
      expect((await next.start("page")).status).toBe(204);
      expect((await next.start("/checkout")).status).toBe(204);
      const fallback = await next.start("/checkout", {}, activated);
      expect(fallback.status).toBe(303);
      expect(fallback.location).toBe(f.original + "/checkout/basico");
      expect((await next.start("/checkout", {}, activated)).status).toBe(204);
    } finally {
      await owner.query("ROLLBACK");
      owner.release();
    }
  });
}, 15000);

test("T3 • conexão fechada antes do 303 preserva o CTA para novo clique", async () => {
  await run(async (db, f) => {
    const doc = await f.document();
    expect(await (await doc.prepare()).json()).toContain("page");
    const owner = await db.connect();
    try {
      await owner.query("BEGIN");
      await owner.query("SELECT FROM projects WHERE id=$1 FOR UPDATE", [
        f.projectId,
      ]);
      const controller = new AbortController();
      const navigation = doc.start("page", {}, {}, controller.signal);
      await expect
        .poll(
          async () =>
            (
              await owner.query(
                "SELECT EXISTS(SELECT FROM pg_stat_activity WHERE pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS blocked",
              )
            ).rows[0].blocked,
        )
        .toBe(true);
      controller.abort();
      await expect(navigation).rejects.toMatchObject({ name: "AbortError" });
      expect((await doc.start("/checkout", {}, activated)).status).toBe(204);
      await owner.query("COMMIT");
      await expect.poll(f.events).toEqual([
        { kind: "navigation", status: null },
        { kind: "uncertain", status: null },
      ]);
      expect((await doc.start("page")).status).toBe(204);
      expect((await doc.start("/checkout", {}, activated)).status).toBe(303);
      expect((await doc.start("/checkout", {}, activated)).status).toBe(204);
    } finally {
      await owner.query("ROLLBACK");
      owner.release();
    }
  });
}, 15000);

test("T3 • desconhecido a 0%, pausa, arquivo e expiração não autorizam ação", async () => {
  await run(async (db, f) => {
    const rates = (await readProjectPercentages(db, f.projectId))!;
    const zeros = await saveProjectPercentages(db, f.projectId, {
      revision: rates.revision,
      percentages: {
        page: { ...rates.percentages.page, unknown: 0 },
        conversion: { ...rates.percentages.conversion, unknown: 0 },
      },
    });
    const allowed = async () => (await (await f.document()).prepare()).json();
    expect(await allowed()).toEqual([]);
    expect(
      (
        await db.query(
          "SELECT DISTINCT category,percentage,selected FROM execution_attempts WHERE project_id=$1",
          [f.projectId],
        )
      ).rows,
    ).toEqual([{ category: "unknown", percentage: 0, selected: false }]);
    await saveProjectPercentages(db, f.projectId, {
      revision: zeros!.revision,
      percentages: rates.percentages,
    });
    const rules = (await readProjectPolicies(db, f.projectId))!;
    const paused = await saveProjectPolicies(db, f.projectId, {
      revision: rules.revision,
      policies: {
        page: { ...rules.policies.page, paused: true },
        conversion: { ...rules.policies.conversion, paused: true },
      },
    });
    expect(await allowed()).toEqual([]);
    await saveProjectPolicies(db, f.projectId, {
      revision: paused!.revision,
      policies: rules.policies,
    });
    for (const [table, field] of [
      ["pages", "archived"],
      ["pages", "paused"],
      ["projects", "archived"],
    ]) {
      const update =
        "UPDATE " +
        table +
        " SET " +
        field +
        "=$2 WHERE " +
        (table === "projects" ? "id" : "project_id") +
        "=$1";
      await db.query(update, [f.projectId, true]);
      expect(await allowed()).toEqual([]);
      await db.query(update, [f.projectId, false]);
    }
    const doc = await f.document();
    expect(await (await doc.prepare()).json()).toContain("/checkout");
    await db.query(
      "UPDATE active_session_links SET expires_at=now() WHERE installation_id=$1",
      [f.installationId],
    );
    expect((await doc.start("/checkout", {}, activated)).status).toBe(204);
    expect(await allowed()).toEqual([]);
    expect(await f.events()).toEqual([]);
  });
}, 15000);

test.each([
  { example: false, unavailable: false },
  { example: true, unavailable: true },
])(
  "T3 • monitoramento ou atribuição indisponível $unavailable",
  async (options) => {
    await run(async (db, f) => {
      const doc = await f.document();
      expect(await (await doc.prepare()).json()).toEqual([]);
      expect((await doc.start("page")).status).toBe(204);
      expect(await f.events()).toEqual([]);
      if (options.unavailable)
        expect(
          (
            await db.query(
              "SELECT DISTINCT category,selected FROM execution_attempts WHERE project_id=$1",
              [f.projectId],
            )
          ).rows,
        ).toEqual([{ category: "unavailable", selected: false }]);
    }, options);
  },
);

test("T3 • outra instância e reinício não herdam permissões de navegação", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const first = await lab(db);
  let second: Awaited<ReturnType<typeof lab>> | undefined;
  try {
    const f = await setup(db, first);
    await pausePage(db, f.projectId);
    const page = await f.document();
    await page.prepare();
    const sent = await page.start("/checkout", {}, activated);
    expect(sent.status).toBe(303);
    await expect.poll(f.events).toHaveLength(2);
    await first.close();
    second = await lab(db);
    const g = await setup(db, second);
    await http(g.original + "/checkout/premium", {
      "sec-fetch-mode": "navigate",
      "sec-fetch-dest": "document",
      "sec-fetch-site": "same-site",
      referer: g.copy + "/",
      cookie: sent.cookie,
    });
    expect(await f.events()).toEqual([
      { kind: "click", status: null },
      { kind: "redirect", status: 303 },
    ]);
    expect(await g.events()).toEqual([]);
  } finally {
    await closeResources([() => (second ?? first).close(), () => db.end()]);
  }
}, 15000);

test("T3 • UUID recusado libera o ticket e a capacidade para outra visita", async () => {
  await run(async (db, f) => {
    await pausePage(db, f.projectId);
    for (let n = 0; n < 257; n++) {
      const doc = await f.document("/vendas", "invalid");
      expect((await doc.prepare()).status).toBe(403);
      if (n === 0) expect((await doc.prepare()).status).toBe(403);
    }
    const valid = await f.document();
    expect(await (await valid.prepare()).json()).toContain("/checkout");
    expect(await f.events()).toEqual([]);
  });
}, 30000);

function receipt(copy: string, cookie: string) {
  return {
    "sec-fetch-mode": "navigate",
    "sec-fetch-dest": "document",
    "sec-fetch-site": "same-site",
    referer: copy + "/",
    cookie,
  };
}

test("T3 • recibos entre abas para o mesmo destino são ambíguos e não permitem reatribuição", async () => {
  await run(async (db, f) => {
    await pausePage(db, f.projectId);
    const issue = async () => {
      const doc = await f.document();
      await doc.prepare();
      const sent = await doc.start("/checkout", {}, activated);
      expect(sent.status).toBe(303);
      return sent;
    };
    const [a, b] = await Promise.all([issue(), issue()]);
    await expect.poll(f.events).toHaveLength(4);
    await http(a.location!, receipt(f.copy, a.cookie + "; " + b.cookie));
    await expect
      .poll(async () =>
        (await f.events()).filter((e) => e.kind === "uncertain"),
      )
      .toHaveLength(2);
    await http(a.location!, receipt(f.copy, a.cookie));
    await http(b.location!, receipt(f.copy, b.cookie));
    expect((await f.events()).some((e) => e.kind === "destination")).toBe(
      false,
    );
  });
}, 15000);

test("T3 • corte e sinais usam o relógio PG17 mesmo com o processo adiantado ou atrasado", async () => {
  await run(async (db, f) => {
    await pausePage(db, f.projectId);
    const expiry = await f.expiry();
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2000-01-01T00:00:00Z"));
      const doc = await f.document();
      expect(await (await doc.prepare()).json()).toContain("/checkout");
      vi.setSystemTime(new Date("2100-01-01T00:00:00Z"));
      const sent = await doc.start("/checkout", {}, activated);
      expect(sent.status).toBe(303);
      await http(sent.location!, receipt(f.copy, sent.cookie));
      await expect.poll(f.events).toEqual([
        { kind: "click", status: null },
        { kind: "redirect", status: 303 },
        { kind: "destination", status: 200 },
      ]);
    } finally {
      vi.useRealTimers();
    }
    expect(await f.expiry()).toEqual(expiry);
  });
}, 15000);

test("T3 • o relógio interno não corrige eventos explícitos inválidos", async () => {
  await run(async (db, f) => {
    const {
      rows: [{ opened }],
    } = await db.query("SELECT clock_timestamp()::text AS opened");
    const decisions = await ordinaryDecisions(
      db,
      f.scope,
      "/vendas",
      f.sessionId,
      opened,
      [],
    );
    const page = decisions.find((d) => d.action === "page")!;
    expect(page.selected).toBe(true);
    const write = createExecutionStore(db, f.scope);
    for (const bad of [
      { kind: "navigation" },
      { kind: "navigation", at: "invalid" },
      { kind: "navigation", at: page.expiresAt },
      { kind: "navigation", at: page.evaluatedAt, extra: true },
    ]) {
      await expect(write(page, bad)).rejects.toThrow(TypeError);
    }
    expect(await f.events()).toEqual([]);
  });
}, 15000);
