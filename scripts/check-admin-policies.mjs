import assert from "node:assert/strict";

// Only the source run writes. Restored releases must return the same private data.
export async function checkAdminPolicies({
  page,
  url,
  get,
  project,
  expected,
}) {
  const base = "/projects/" + project;
  const pages = base + "/pages";
  const redirect = base + "/redirect";
  const ctas = (id) => pages + "/" + id + "/ctas";
  async function read(path) {
    try {
      return await get(path);
    } catch {
      // Playwright errors may include session headers.
      throw Error("Falha na leitura privada de " + path);
    }
  }
  async function settings() {
    return {
      config: await read(base + "/policies"),
      traffic: await read(base + "/percentages"),
    };
  }
  async function snapshot() {
    const matches = (await read(pages)).filter(
      (item) => item.path === "/vendas",
    );
    assert.equal(matches.length, 1);
    const { id, revision, archived } = matches[0];
    return {
      page: { id, revision, archived },
      ctas: await read(ctas(id)),
      ...(await settings()),
    };
  }
  if (expected !== undefined) {
    const actual = await snapshot();
    assert.deepEqual(actual, expected);
    return actual;
  }

  const { csrf } = await read("/report");
  assert.ok(typeof csrf === "string" && csrf.length > 0);
  async function post(path, data, status = 200) {
    const headers = { Origin: url };
    if (status !== 403) headers["X-CSRF-Token"] = csrf;
    const response = await page.request
      .post(url + path, {
        data,
        headers,
        maxRedirects: 0,
      })
      .catch(() => {
        throw Error("Falha no POST privado de " + path);
      });
    assert.equal(response.status(), status, path);
    if (status === 200) return response.json();
  }

  await post(pages, { path: "/vendas" }, 403);
  const created = await post(pages, { path: "/vendas" });
  assert.equal(created.path, "/vendas");
  const path = ctas(created.id);
  const offer = {
    source: "/checkout",
    name: "Oferta inicial",
    destination: "/checkout/basico",
    revision: null,
  };
  await post(path, offer, 403);
  const initial = await post(path, offer);
  assert.ok(initial.id && initial.revision);
  assert.deepEqual(initial, {
    ...offer,
    id: initial.id,
    revision: initial.revision,
  });
  const edit = {
    ...offer,
    name: "Oferta atualizada",
    destination: "/oferta/t6",
    revision: initial.revision,
  };
  const edited = await post(path, edit);
  assert.ok(edited.revision && edited.revision !== initial.revision);
  assert.deepEqual(edited, {
    ...edit,
    id: initial.id,
    revision: edited.revision,
  });
  await post(path, { ...edit, name: "Revisão vencida" }, 409);
  assert.deepEqual(await read(path), [edited]);

  const before = await settings();
  const pageChange = {
    action: "page",
    policyRevision: before.config.revision,
    percentageRevision: before.traffic.revision,
    rule: { enabled: true, paused: false, destination: "/pagina/t6" },
    rates: { paid: 10, organic: 20, referral: 30, unknown: 40 },
  };
  await post(redirect, pageChange, 403);
  const first = await post(redirect, pageChange);
  assert.deepEqual(first.config.policies, {
    ...before.config.policies,
    page: pageChange.rule,
  });
  assert.deepEqual(first.traffic.percentages, {
    ...before.traffic.percentages,
    page: pageChange.rates,
  });
  assert.equal(first.config.history.length, 1);
  assert.deepEqual(await settings(), first);

  const conversion = {
    action: "conversion",
    policyRevision: first.config.revision,
    percentageRevision: first.traffic.revision,
    rule: { enabled: true, paused: false },
    rates: { paid: 90, organic: 80, referral: 70, unknown: 60 },
  };
  // A stale percentage revision must roll back even the preceding policy write.
  await post(
    redirect,
    { ...conversion, policyRevision: before.config.revision },
    409,
  );
  await post(
    redirect,
    { ...conversion, percentageRevision: before.traffic.revision },
    409,
  );
  assert.deepEqual(await settings(), first);
  const second = await post(redirect, conversion);
  assert.deepEqual(second.config.policies, {
    page: pageChange.rule,
    conversion: { ...conversion.rule, destination: "/" },
  });
  assert.deepEqual(second.traffic.percentages, {
    page: pageChange.rates,
    conversion: conversion.rates,
  });
  assert.notEqual(second.config.revision, first.config.revision);
  assert.notEqual(second.traffic.revision, first.traffic.revision);
  assert.deepEqual(second.config.history.slice(1), first.config.history);
  for (const { config } of [first, second]) {
    const latest = config.history[0];
    assert.equal(latest.revision, config.revision);
    assert.deepEqual(latest.policies, config.policies);
    assert.equal(new Date(latest.changedAt).toISOString(), latest.changedAt);
  }
  const actual = await snapshot();
  assert.deepEqual(actual, {
    page: { id: created.id, revision: created.revision, archived: false },
    ctas: [edited],
    ...second,
  });
  return actual;
}
