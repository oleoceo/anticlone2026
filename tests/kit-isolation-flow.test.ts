import { closeResources } from "./close-resources.js";
import { chromium, type Page, type Request } from "@playwright/test";
import { Pool } from "pg";
import { expect, test } from "vitest";
import {
  getEndpointSelection,
  saveEndpointSelection,
} from "../apps/admin/endpoint-selection.js";
import { lab } from "../apps/lab/index.js";

async function executeBlock(tab: Page, block: string) {
  await tab.evaluate(async (html) => {
    const template = document.createElement("template");
    template.innerHTML = html.trim();
    const module = template.content.querySelector('script[type="module"]');
    if (
      !module ||
      template.content.childNodes.length !== 1 ||
      module.hasAttribute("src")
    )
      throw Error("Bloco de módulo inválido");

    // Aguarda também os fetch iniciados sem await pelos dois artefatos.
    const pending: Promise<Response>[] = [];
    const original = window.fetch;
    window.fetch = (...args) => {
      const result = original(...args);
      pending.push(result);
      return result;
    };
    try {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        const timer = setTimeout(
          () => reject(Error("Módulo não concluiu")),
          5000,
        );
        window.addEventListener(
          "kit-finished",
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
        script.onerror = () => reject(Error("Falha ao importar módulo"));
        script.type = "module";
        // O marcador só executa depois do import relativo e da chamada do bloco.
        script.textContent =
          module.textContent +
          '\n;window.dispatchEvent(new Event("kit-finished"));';
        document.body.append(script);
      });
      // Os módulos aguardam o lock da sessão antes de iniciar o fetch.
      const registry = Reflect.get(
        window,
        Symbol.for("anticlone.session.v1"),
      ) as { pending: Map<string, Promise<unknown>> } | undefined;
      if (registry) await Promise.all(registry.pending.values());
      await Promise.allSettled(pending);
    } finally {
      window.fetch = original;
    }
  }, block);
}

test("T4 • kits manuais isolados entre dois laboratórios simultâneos", async () => {
  if (!process.env.DATABASE_URL) throw Error("use scripts/check.sh");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const cleanup: Array<() => Promise<unknown>> = [];
  try {
    const a = await lab(db);
    cleanup.unshift(() => a.close());
    const b = await lab(db);
    cleanup.unshift(() => b.close());
    const browser = await chromium.launch();
    cleanup.unshift(() => browser.close());

    async function configure(local: typeof a, alternate: "runtime" | "legacy") {
      const current = await getEndpointSelection(db, local.project, local.id);
      if (!current) throw Error("Instalação ausente");
      await saveEndpointSelection(db, local.project, local.id, {
        revision: current.revision,
        mode: "individual",
        runtime: alternate === "runtime" ? "alternate" : "default",
        legacy: alternate === "legacy" ? "alternate" : "default",
      });
      const kit = await local.kit(local.project, local.id);
      if (!kit) throw Error("Kit ausente");
      return { local, kit, alternate };
    }
    const first = await configure(a, "runtime");
    const second = await configure(b, "legacy");
    const observations = async (id: string) =>
      (
        await db.query(
          "SELECT source, payload->>'origin' AS origin FROM observations WHERE installation_id=$1 ORDER BY source",
          [id],
        )
      ).rows;

    // Primeiro as duas direções negativas, sem observações dos controles positivos.
    for (const crossed of [true, false]) {
      for (const [owner, other] of [
        [first, second],
        [second, first],
      ] as const) {
        const { local, kit, alternate } = owner;
        const host = crossed ? other.local : local;
        const origin = host.urls[0];
        for (const [source, block] of [
          ["runtime", kit.bootstrap],
          ["legacy", kit.legacy],
        ] as const) {
          const tab = await browser.newPage({
            viewport: { width: 360, height: 740 },
          });
          try {
            const posts: Request[] = [];
            tab.on("request", (req) => {
              if (req.method() === "POST") posts.push(req);
            });
            const url = origin + "/vendas?mode=manual";
            await tab.goto(url, { timeout: 5000 });
            expect(tab.url()).toBe(url);
            expect(await tab.locator('script[type="module"]').count()).toBe(0);
            expect(posts).toHaveLength(0);
            await executeBlock(tab, block);
            if (crossed) {
              expect(posts).toHaveLength(0);
              expect(await observations(a.id)).toEqual([]);
              expect(await observations(b.id)).toEqual([]);
            } else {
              const target =
                source === alternate ? local.alternateEndpoint : local.endpoint;
              expect(posts.map((req) => req.url())).toEqual([target]);
              expect(posts[0].postDataJSON()).toMatchObject({
                source,
                installationId: local.id,
                origin,
              });
              expect((await posts[0].response())?.ok()).toBe(true);
            }
          } finally {
            await tab.close();
          }
        }
      }
    }
    for (const local of [a, b]) {
      expect(await observations(local.id)).toEqual(
        ["legacy", "runtime"].map((source) => ({
          source,
          origin: local.urls[0],
        })),
      );
    }
    for (const { local, kit } of [first, second]) {
      const tab = await browser.newPage({
        viewport: { width: 360, height: 740 },
      });
      try {
        const origin = local.urls[0];
        await tab.goto(origin + "/vendas?mode=manual");
        const [runtime, legacy] = await Promise.all([
          tab.waitForResponse(
            (res) =>
              res.request().method() === "POST" &&
              res.url() === kit.targets.bootstrap.url,
          ),
          tab.waitForResponse(
            (res) =>
              res.request().method() === "POST" &&
              res.url() === kit.targets.legacy.url,
          ),
          tab.evaluate(
            (blocks) => {
              for (const block of blocks) {
                const template = document.createElement("template");
                template.innerHTML = block;
                const entry =
                  template.content.querySelector("script[async][src]");
                if (!entry) throw Error("Script ausente");
                const script = document.createElement("script");
                for (const attribute of entry.attributes)
                  script.setAttribute(attribute.name, attribute.value);
                document.body.append(script);
              }
            },
            [kit.compact.bootstrap, kit.compact.legacy],
          ),
        ]);
        for (const [response, source] of [
          [runtime, "runtime"],
          [legacy, "legacy"],
        ] as const) {
          expect(response.ok()).toBe(true);
          expect(response.request().postDataJSON()).toMatchObject({
            source,
            installationId: local.id,
            origin,
          });
        }
        expect((await observations(local.id)).map((row) => row.source)).toEqual(
          ["legacy", "legacy", "runtime", "runtime"],
        );
      } finally {
        await tab.close();
      }
    }
  } finally {
    await closeResources([...cleanup, () => db.end()]);
  }
}, 30000);
