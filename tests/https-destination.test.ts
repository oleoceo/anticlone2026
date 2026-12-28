import { expect, test } from "vitest";
import { parseHttpsDestination } from "../apps/shared/https-destination.js";

test("normaliza host e porta preservando o caminho HTTPS", () => {
  const url = parseHttpsDestination(
    "https://EXAMPLE.test:443/.well-known/a..b",
  );
  expect(url).toBeInstanceOf(URL);
  expect(url?.href).toBe("https://example.test/.well-known/a..b");
  expect(parseHttpsDestination("https://example.test")?.href).toBe(
    "https://example.test/",
  );
});

test.each([
  null,
  {},
  "http://example.test",
  "https://127.0.0.1",
  "https://127.1",
  "https://0x7f000001",
  "https://2130706433",
  "https://[::1]",
  "https://example.localhost",
  "https://example.test/../a",
  "https://example.test/./a",
  "https://example.test/%2e%2e/a",
  "https://example.test/?x",
  "https://example.test/#x",
  "https://example.999",
  "https://bad_name.test",
  "https://example.test:8443",
  "https://user@example.test",
])("recusa destino inválido %j", (value) => {
  expect(parseHttpsDestination(value)).toBeNull();
});

test("limita rótulos, hostname e endereço completo", () => {
  const label = "a".repeat(63);
  const host = [label, label, label, "b".repeat(61)].join(".");
  const address = ("https://" + host + "/").padEnd(512, "x");
  expect(parseHttpsDestination(address)?.href).toBe(address);
  expect(parseHttpsDestination(address + "x")).toBeNull();
  expect(parseHttpsDestination("https://" + host + "b")).toBeNull();
  expect(parseHttpsDestination("https://" + label + "a.test")).toBeNull();
});
