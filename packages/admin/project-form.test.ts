import { describe, expect, it } from "vitest";
import { normalizeLabOrigin } from "./project-form.js";

describe("normalizeLabOrigin", () => {
  it.each([
    ["127.0.0.1:1", "http://127.0.0.1:1"],
    ["127.0.0.1:443/", "http://127.0.0.1:443"],
    ["http://127.0.0.1:8080", "http://127.0.0.1:8080"],
    ["  http://127.0.0.1:65535/  ", "http://127.0.0.1:65535"],
  ])("normaliza %j", (input, expected) => {
    expect(normalizeLabOrigin(input)).toBe(expected);
  });

  it.each([
    "",
    "127.0.0.1",
    "127.0.0.1:",
    "127.0.0.1:0",
    "http://127.0.0.1:80/",
    "127.0.0.1:01",
    "127.0.0.1:65536",
    "127.0.0.1:100000",
    "127.0.0.1:+1",
    "127.0.0.1:-1",
    "127.0.0.1:1.5",
    "127.0.0.1:1e3",
    "127.0.0.1: 1",
    "localhost:3000",
    "127.1:3000",
    "127.0.0.2:3000",
    "https://127.0.0.1:3000",
    "HTTP://127.0.0.1:3000",
    "http://user@127.0.0.1:3000",
    "127.0.0.1:3000//",
    "127.0.0.1:3000/path",
    "127.0.0.1:3000?q",
    "127.0.0.1:3000#frag",
  ])("rejeita %j", (input) => {
    expect(() => normalizeLabOrigin(input)).toThrow(TypeError);
  });
});
