import { expect, test } from "vitest";
import { classifySmtpFailure } from "../apps/lab/smtp-failure.js";

const secret = "marcador-privado";
const envelope = { code: "EENVELOPE", command: "RCPT TO", responseCode: 550 };
const unknownFailure = { kind: "uncertain", reason: "unknown" };

test.each([
  ["EPROTOCOL", "CONN", 421, "greeting", "temporary"],
  ["EENVELOPE", "MAIL FROM", 553, "mail", "permanent"],
  ["EENVELOPE", "RCPT TO", 550, "recipient", "permanent"],
  ["EENVELOPE", "DATA", 451, "data", "temporary"],
  ["EMESSAGE", "DATA", 554, "final", "permanent"],
  ["EMESSAGE", "DATA", 451, "final", "temporary"],
] as const)(
  "T3 • rejeição SMTP %s %s %i",
  (code, command, responseCode, stage, permanence) => {
    const error = Object.assign(new Error(secret), {
      code,
      command,
      responseCode,
      response: responseCode + " " + secret,
      rejected: [secret],
      rejectedErrors: [new Error(secret)],
      envelope: { from: secret },
    });
    const failure = classifySmtpFailure(error);
    expect(failure).toStrictEqual({
      kind: "rejected",
      stage,
      smtpCode: responseCode,
      permanence,
    });
    expect(JSON.stringify(failure)).not.toContain(secret);
  },
);

test("T3 • reset após o corpo não comprova rejeição nem aceite", () => {
  for (const error of [
    { code: "ECONNRESET", command: "DATA" },
    {
      code: "ESOCKET",
      originalCode: "ECONNRESET",
      command: "CONN",
      responseCode: 554,
    },
    { code: "EPIPE" },
  ]) {
    expect(classifySmtpFailure(error)).toStrictEqual({
      kind: "uncertain",
      reason: "interrupted",
    });
  }
});

test.each([
  "ECONNECTION",
  "ETIMEDOUT",
  "ESOCKET",
  "ECONNREFUSED",
  "EDNS",
  "ETLS",
])(
  "T3 • falha de transporte %s permanece incerta mesmo com texto SMTP",
  (code) => {
    const error = {
      code,
      command: "CONN",
      responseCode: 421,
      response: "550 " + secret,
    };
    expect(classifySmtpFailure(error)).toStrictEqual({
      kind: "uncertain",
      reason: "transport",
    });
  },
);

test("T3 • não infere rejeição de texto, campos herdados ou combinações inválidas", () => {
  for (const error of [
    undefined,
    null,
    false,
    550,
    Symbol(),
    "550 RCPT TO " + secret,
    new Error("554 DATA " + secret),
    Object.create(envelope),
    Object.assign([], envelope),
    { responseCode: 550, command: "RCPT TO" },
    { responseCode: 550, code: "EENVELOPE" },
    { code: "EMESSAGE", command: "DATA", response: "554 " + secret },
    { ...envelope, command: "CONN" },
    { ...envelope, code: "EMESSAGE" },
    { ...envelope, code: "EPROTOCOL" },
    { ...envelope, command: "rcpt to" },
    { ...envelope, code: ["EENVELOPE"] },
    { ...envelope, command: ["RCPT TO"] },
  ])
    expect(classifySmtpFailure(error)).toStrictEqual(unknownFailure);
  for (const responseCode of [
    undefined,
    null,
    "550",
    [550],
    250,
    354,
    399,
    499.5,
    600,
    NaN,
    Infinity,
  ]) {
    expect(classifySmtpFailure({ ...envelope, responseCode })).toStrictEqual(
      unknownFailure,
    );
  }
});

test("T3 • não executa getters nem propaga exceções ou conteúdo privado", () => {
  let reads = 0;
  const get = () => {
    reads++;
    throw new Error(secret);
  };
  for (const key of ["code", "command", "responseCode"]) {
    const error = Object.defineProperty({ ...envelope }, key, { get });
    expect(classifySmtpFailure(error)).toStrictEqual(unknownFailure);
  }
  const error = Object.defineProperties(
    { ...envelope },
    { message: { get }, response: { get }, stack: { get } },
  );
  expect(classifySmtpFailure(error)).toStrictEqual({
    kind: "rejected",
    stage: "recipient",
    smtpCode: 550,
    permanence: "permanent",
  });
  const guarded = new Proxy(envelope, { getOwnPropertyDescriptor: get });
  expect(classifySmtpFailure(guarded)).toStrictEqual(unknownFailure);
  expect(reads).toBe(0);
  const { proxy, revoke } = Proxy.revocable(envelope, {});
  revoke();
  expect(classifySmtpFailure(proxy)).toStrictEqual(unknownFailure);
});
