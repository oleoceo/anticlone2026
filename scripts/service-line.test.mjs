import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import test from "node:test";
import { serviceLine } from "./service-line.mjs";

test("aguarda o restante da porta e ignora a linha seguinte", async () => {
  const out = new PassThrough();
  const result = serviceLine(out);
  out.write("43");
  setImmediate(() => out.end("123\r\nextra\n"));
  assert.equal(await result, "43123");
});
test("recusa prefixo sem fim de linha", async () => {
  await assert.rejects(serviceLine(new PassThrough().end("43")), /incompleta/);
});
test("limita a espera por prontidão", async () => {
  await assert.rejects(serviceLine(new PassThrough(), 10), /Prazo/);
});
