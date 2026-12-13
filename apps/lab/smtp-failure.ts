import { types } from "node:util";

type RejectionStage = "greeting" | "mail" | "recipient" | "data" | "final";

export type SmtpFailure =
  | {
      kind: "rejected";
      stage: RejectionStage;
      smtpCode: number;
      permanence: "temporary" | "permanent";
    }
  | { kind: "uncertain"; reason: "transport" | "interrupted" | "unknown" };

// No transporte local, DATA identifica tanto o comando quanto a resposta
// após o corpo. Apenas o código do Nodemailer distingue essas duas fases.
function rejectionStage(
  code: unknown,
  command: unknown,
): RejectionStage | null {
  if (code === "EPROTOCOL" && command === "CONN") return "greeting";
  if (code === "EMESSAGE" && command === "DATA") return "final";
  if (code === "EENVELOPE") {
    if (command === "MAIL FROM") return "mail";
    if (command === "RCPT TO") return "recipient";
    if (command === "DATA") return "data";
  }
  return null;
}

function field(error: object, key: string): unknown {
  return Object.getOwnPropertyDescriptor(error, key)?.value;
}

export function classifySmtpFailure(error: unknown): SmtpFailure {
  if (
    !error ||
    typeof error !== "object" ||
    types.isProxy(error) ||
    Array.isArray(error)
  )
    return { kind: "uncertain", reason: "unknown" };

  const code = field(error, "code");
  const stage = rejectionStage(code, field(error, "command"));
  const smtpCode = field(error, "responseCode");
  if (
    stage &&
    typeof smtpCode === "number" &&
    Number.isInteger(smtpCode) &&
    smtpCode >= 400 &&
    smtpCode <= 599
  ) {
    return {
      kind: "rejected",
      stage,
      smtpCode,
      permanence: smtpCode < 500 ? "temporary" : "permanent",
    };
  }
  const cause = code === "ESOCKET" ? field(error, "originalCode") : code;
  if (cause === "ECONNRESET" || cause === "EPIPE" || cause === "ECONNABORTED")
    return { kind: "uncertain", reason: "interrupted" };
  if (
    code === "ESOCKET" ||
    code === "ECONNECTION" ||
    code === "ECONNREFUSED" ||
    code === "ETIMEDOUT" ||
    code === "EDNS" ||
    code === "ETLS"
  )
    return { kind: "uncertain", reason: "transport" };
  return { kind: "uncertain", reason: "unknown" };
}
