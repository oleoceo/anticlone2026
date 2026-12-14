import { setTimeout as wait } from "node:timers/promises";
import type { Pool } from "pg";
import type { lab } from "./index.js";
import { listPages } from "../admin/pages.js";
import {
  readProjectPolicies,
  saveProjectPolicies,
} from "../admin/project-policies.js";
import {
  readProjectPercentages,
  saveProjectPercentages,
} from "../admin/project-percentages.js";
import { savePageCta } from "../admin/page-ctas.js";
import { ctaPaths } from "../../packages/policies/checkout.js";
import { labOrigin } from "../admin/origin-access.js";

// Called only at preview startup for the project just created by lab().
export async function prepareExample(
  db: Pool,
  local: Awaited<ReturnType<typeof lab>>,
) {
  const {
    project,
    urls: [original],
  } = local;
  if (!labOrigin(original)) throw Error("Original local inválido.");
  const policies = await readProjectPolicies(db, project);
  const rates = await readProjectPercentages(db, project);
  if (
    !policies ||
    !rates ||
    policies.history.length ||
    Object.values(rates.percentages).some((row) =>
      Object.values(row).some(Boolean),
    )
  )
    return;
  const rule = { enabled: true, paused: false, destination: "/vendas" };
  const all = { paid: 100, organic: 100, referral: 100, unknown: 100 };
  for (const path of ["/", "/vendas"]) {
    const res = await fetch(original + path + "?mode=manual", {
      redirect: "error",
      signal: AbortSignal.timeout(3000),
    });
    await res.text();
    if (!res.ok) throw Error("Original local indisponível.");
    const find = async () =>
      (await listPages(db, project))?.find((p) => p.path === path && p.served);
    let page = await find();
    for (let i = 0; !page && i < 50; i++) {
      await wait(40);
      page = await find();
    }
    if (!page) throw Error("Página do exemplo indisponível.");
    for (const source of ctaPaths) {
      const destination = source === "/checkout" ? "/checkout/premium" : source;
      await savePageCta(db, project, page.id, {
        revision: null,
        name:
          source === "/checkout/basico"
            ? "Plano Básico"
            : source === "/checkout"
              ? "Oferta principal"
              : "Plano Premium",
        source,
        destination,
      });
    }
  }
  await saveProjectPercentages(db, project, {
    revision: rates.revision,
    percentages: { page: all, conversion: all },
  });
  await saveProjectPolicies(db, project, {
    revision: policies.revision,
    policies: { page: rule, conversion: rule },
  });
}
