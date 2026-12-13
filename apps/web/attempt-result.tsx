import type { SmtpFailure } from "../lab/smtp-failure.js";

type RejectedStage = Extract<SmtpFailure, { kind: "rejected" }>["stage"];
type RejectedPermanence = Extract<
  SmtpFailure,
  { kind: "rejected" }
>["permanence"];
type UncertainReason = Extract<SmtpFailure, { kind: "uncertain" }>["reason"];

const STAGE_LABELS: Record<RejectedStage, string> = {
  greeting: "saudação inicial",
  mail: "remetente",
  recipient: "destinatário",
  data: "envio dos dados",
  final: "confirmação final",
};

const PERMANENCE_LABELS: Record<RejectedPermanence, string> = {
  temporary: "4xx",
  permanent: "5xx",
};

const REASON_LABELS: Record<UncertainReason, string> = {
  transport: "falha de transporte local",
  interrupted: "conexão local interrompida",
  unknown: "causa não identificada",
};

function formatCode(smtpCode: number) {
  return Number.isInteger(smtpCode) && smtpCode >= 400 && smtpCode <= 599
    ? String(smtpCode)
    : "indisponível";
}

export function AttemptResult({ failure }: { failure: SmtpFailure | null }) {
  if (!failure) return null;
  if (failure.kind === "rejected") {
    return (
      <span>
        <code className="warning">
          {PERMANENCE_LABELS[failure.permanence]} · código{" "}
          {formatCode(failure.smtpCode)} · estágio local:{" "}
          {STAGE_LABELS[failure.stage]}.
        </code>
      </span>
    );
  }
  return (
    <span>
      <code className="warning">
        Resultado incerto ({REASON_LABELS[failure.reason]}). Não confirma
        entrega nem rejeição. Não haverá reenvio automático.
      </code>
    </span>
  );
}
