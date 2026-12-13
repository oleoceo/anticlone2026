import { afterEach, expect, it, vi } from "vitest";
import { inspectEndpoints } from "../../apps/lab/endpoints.js";

afterEach(() => vi.unstubAllGlobals());

it("checks only the fixed routes and compares bytes independently", async () => {
  const request = vi.fn(
    async (url: string) =>
      new Response(url.includes("legacy") ? "throw Error()" : "abc"),
  );
  vi.stubGlobal("fetch", request);
  const { version, components } = await inspectEndpoints();
  expect(version).toBe("1.1.0");
  const urls = [4330, 4331].flatMap((port) =>
    [
      "/bootstrap.js",
      "/assets/bootstrap/v1.0.0.js",
      "/assets/legacy/v1.0.0.js",
      "/assets/bootstrap/v1.1.0.js",
      "/legacy.js",
      "/assets/legacy/v1.1.0.js",
    ].map((path) => `http://127.0.0.1:${port}${path}`),
  );
  expect(request.mock.calls.map(([url]) => url).sort()).toEqual(urls.sort());
  for (const url of urls)
    expect(request).toHaveBeenCalledWith(url, {
      redirect: "error",
      signal: expect.any(AbortSignal),
    });
  expect(components.map((c) => [c.component, c.available, c.equal])).toEqual([
    ["bootstrap", true, true],
    ["legacy", true, true],
  ]);
  expect(components[0].routes[0].alias.sha256).toBe(
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});

it("distinguishes alias drift from differences between ports", async () => {
  vi.stubGlobal(
    "fetch",
    async (url: string) =>
      new Response(
        url.includes("legacy")
          ? new URL(url).port
          : url.endsWith("/bootstrap.js")
            ? "a"
            : "b",
      ),
  );
  const { components } = await inspectEndpoints();
  expect(components.map((c) => c.equal)).toEqual([false, false]);
  expect(components.map((c) => c.routes.map((r) => r.equal))).toEqual([
    [false, false],
    [true, true],
  ]);
});

it("isolates timeouts, redirects, empty bodies and HTTP failures", async () => {
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.includes("legacy")) return new Response("ok");
    if (url.endsWith("4330/bootstrap.js"))
      throw new DOMException("", "TimeoutError");
    if (url.includes("4330"))
      return Response.redirect("https://example.invalid");
    return url.endsWith("/bootstrap.js")
      ? new Response("")
      : new Response("error", { status: 503 });
  });
  const {
    components: [bootstrap, legacy],
  } = await inspectEndpoints();
  expect(bootstrap).toMatchObject({ available: false, equal: false });
  for (const route of bootstrap.routes) {
    expect(route.equal).toBe(false);
    for (const result of [route.alias, route.versioned])
      expect(result).toMatchObject({ available: false, sha256: null });
  }
  expect(legacy).toMatchObject({ available: true, equal: true });
});

it("ignora respostas acima de 1 MiB", async () => {
  vi.stubGlobal(
    "fetch",
    async () => new Response(new Uint8Array(1024 * 1024 + 1)),
  );
  const { components } = await inspectEndpoints();
  expect(components.every((c) => !c.available && !c.equal)).toBe(true);
});
