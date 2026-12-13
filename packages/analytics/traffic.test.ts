import { describe, expect, it } from "vitest";
import { classifyTraffic } from "./traffic.js";

describe("T5 • atribuição de tráfego por sinais sintéticos", () => {
  it("distingue dados indisponíveis de uma observação sem sinais", () => {
    expect(classifyTraffic(null)).toStrictEqual({
      category: "unavailable",
      platform: null,
      reason: "unavailable",
    });
    expect(classifyTraffic([])).toStrictEqual({
      category: "unknown",
      platform: null,
      reason: "insufficient",
    });
  });

  it.each(["meta", "google", "tiktok", "bing", "other"])(
    "não infere categoria pela plataforma %s, mas a associa a uma categoria explícita",
    (platform) => {
      const signal = { kind: "platform", platform };
      expect(classifyTraffic([signal])).toStrictEqual({
        category: "unknown",
        platform: null,
        reason: "insufficient",
      });
      const attributed = { category: "paid", platform, reason: "attributed" };
      expect(classifyTraffic([{ kind: "paid", platform }])).toStrictEqual(
        attributed,
      );
      expect(classifyTraffic([signal, { kind: "paid" }])).toStrictEqual(
        attributed,
      );
    },
  );

  it("plataformas distintas sem categoria continuam insuficientes", () => {
    expect(
      classifyTraffic([
        { kind: "platform", platform: "meta" },
        { kind: "platform", platform: "bing" },
      ]),
    ).toStrictEqual({
      category: "unknown",
      platform: null,
      reason: "insufficient",
    });
  });

  it.each(["paid", "organic", "referral"])(
    "preserva a categoria %s sem plataforma, com duplicatas e com plataformas divergentes",
    (kind) => {
      const category = { kind };
      const direct = { kind, platform: "google" };
      const platform = { kind: "platform", platform: "google" };
      const expected = { category: kind, platform: null, reason: "attributed" };
      expect(classifyTraffic([category])).toStrictEqual(expected);
      const signals = [
        category,
        direct,
        platform,
        { ...direct },
        { ...platform },
      ];
      for (const input of [signals, [...signals].reverse()]) {
        expect(classifyTraffic(input)).toStrictEqual({
          ...expected,
          platform: "google",
        });
      }
      for (const extra of [
        { kind, platform: "other" },
        { kind: "platform", platform: "meta" },
      ]) {
        expect(classifyTraffic([...signals, extra])).toStrictEqual(expected);
        expect(classifyTraffic([extra, ...signals])).toStrictEqual(expected);
      }
    },
  );

  it.each([
    ["paid", "organic"],
    ["paid", "referral"],
    ["organic", "referral"],
  ])(
    "não desempata %s e %s por ordem, plataforma ou maioria",
    (first, second) => {
      const a = { kind: first, platform: "tiktok" };
      const b = { kind: second, platform: "tiktok" };
      const conflict = {
        category: "unknown",
        platform: null,
        reason: "conflict",
      };
      expect(classifyTraffic([a, b])).toStrictEqual(conflict);
      expect(classifyTraffic([b, a, { ...a }])).toStrictEqual(conflict);
      expect(classifyTraffic([a, { ...b, platform: "bing" }])).toStrictEqual(
        conflict,
      );
    },
  );
});
