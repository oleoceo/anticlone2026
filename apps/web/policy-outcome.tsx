import { ctaPaths } from "../../packages/policies/checkout.js";
import type { createPolicyReader } from "../lab/policy-evaluation.js";

type PolicyEvaluation = NonNullable<
  Awaited<ReturnType<ReturnType<typeof createPolicyReader>>>
>;
type Attribution = PolicyEvaluation["attribution"];
type ActionOutcome = PolicyEvaluation["page"];
type Selection = NonNullable<ActionOutcome["selection"]>;

const CATEGORY_LABELS: Record<Attribution["category"], string> = {
  paid: "Pago",
  organic: "Orgânico",
  referral: "Referência",
  unknown: "Direto ou desconhecido",
  unavailable: "Indisponível",
};

const ATTRIBUTION_REASON_LABELS: Record<Attribution["reason"], string> = {
  attributed: "Atribuída",
  insufficient: "Sinais insuficientes",
  conflict: "Sinais conflitantes",
  unavailable: "Sem medição de sinais",
};

const PLATFORM_LABELS: Record<
  Exclude<Attribution["platform"], null>,
  string
> = {
  meta: "Meta",
  google: "Google",
  tiktok: "TikTok",
  bing: "Bing",
  other: "Outra plataforma",
};

const BLOCKER_LABELS: Record<string, string> = {
  outside_lab_copy: "Fora da cópia controlada do laboratório",
  authorized_route: "Rota ou origem autorizada",
  unconfirmed: "Incidente não confirmado",
  archived: "Projeto ou página arquivada",
  paused: "Política ou página pausada",
  inactive: "Política desabilitada",
  late: "Prazo de página excedido",
  invalid_destination: "Destino oficial não configurado ou inválido",
  unlinked: "Sem sessão autorizada vigente",
  unavailable: "Atribuição de tráfego indisponível",
  disabled: "Percentual em 0% para esta categoria",
};

const SELECTION_REASON_LABELS: Record<Selection["reason"], string> = {
  included: "Selecionada na amostra",
  excluded: "Não selecionada na amostra",
  disabled: "Desativada por percentual (0%)",
  unlinked: "Sem vínculo de sessão autorizada",
  unavailable: "Seleção indisponível",
};

const ACTIONS: readonly {
  key: "page" | "conversion";
  title: string;
}[] = [
  { key: "page", title: "Página" },
  { key: "conversion", title: "Conversão (CTA)" },
];

function localPreview(value: string | null, action: "page" | "conversion") {
  if (!value || !URL.canParse(value)) return null;
  const { origin, hostname, port, protocol } = new URL(value);
  if (protocol !== "http:" || hostname !== "127.0.0.1" || !port || port === "0")
    return null;
  const paths =
    action === "page" ? ["/?mode=manual", "/vendas?mode=manual"] : ctaPaths;
  return paths.some((path) => value === origin + path) ? value : null;
}

function parseUtc(value: string): string | null {
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function formatUtc(iso: string): string {
  return iso.replace("T", " ").replace("Z", " UTC");
}

function translateBlocker(code: string): string {
  return BLOCKER_LABELS[code] ?? "Bloqueio de elegibilidade";
}

function formatAttribution(attribution: Attribution): string {
  return `${CATEGORY_LABELS[attribution.category]} · ${ATTRIBUTION_REASON_LABELS[attribution.reason]}`;
}

function formatPlatform(attribution: Attribution): string {
  if (attribution.category === "unavailable") return "Indisponível";
  if (attribution.platform === null) return "Não identificada";
  return PLATFORM_LABELS[attribution.platform];
}

function formatSelection(selection: ActionOutcome["selection"]): string {
  if (selection === null) return "Não avaliada (política inelegível)";
  return SELECTION_REASON_LABELS[selection.reason];
}

function formatPercentage(selection: ActionOutcome["selection"]): string {
  if (selection === null) return "Não aplicável";
  if (selection.percentage === null) return "Indisponível";
  return `${selection.percentage}%`;
}

const modes = {
  monitor: "Monitoramento",
  page: "Proteção de página",
  conversion: "Proteção de CTA",
  combined: "Proteção combinada",
};

export function PolicyOutcome({ result }: { result: PolicyEvaluation }) {
  const checkedAtIso = parseUtc(result.checkedAt);

  return (
    <section aria-label="Resultado da avaliação local">
      <p>
        Diagnóstico local em laboratório. Elegibilidade e seleção não executam
        nem confirmam redirecionamentos.
      </p>
      <dl className="receipts">
        <div>
          <dt>Modo configurado</dt>
          <dd>{modes[result.mode]}</dd>
        </div>
        <div>
          <dt>Seleção neste cenário</dt>
          <dd>
            {result.selected === 2
              ? "Página e CTA selecionados"
              : result.selected === 1
                ? result.page.selection?.selected
                  ? "Somente página selecionada"
                  : "Somente CTA selecionado"
                : "Nenhuma ação selecionada"}
          </dd>
        </div>
        <div>
          <dt>Avaliado em</dt>
          <dd>
            {checkedAtIso ? (
              <time dateTime={checkedAtIso}>{formatUtc(checkedAtIso)}</time>
            ) : (
              "Indisponível"
            )}
          </dd>
        </div>
        <div>
          <dt>Atribuição sintética</dt>
          <dd>{formatAttribution(result.attribution)}</dd>
        </div>
        <div>
          <dt>Plataforma</dt>
          <dd>{formatPlatform(result.attribution)}</dd>
        </div>
      </dl>
      {ACTIONS.map(({ key, title }) => {
        const outcome = result[key];
        const preview = localPreview(result.preview[key], key);
        const blockers = [...new Set(outcome.blockers)];
        return (
          <article key={key}>
            <h3>{title}</h3>
            <dl className="receipts">
              <div>
                <dt>Elegibilidade</dt>
                <dd className={outcome.eligible ? "match" : "warning"}>
                  {outcome.eligible
                    ? "Elegível no laboratório autorizado"
                    : "Inelegível"}
                </dd>
              </div>
              <div>
                <dt>Bloqueios</dt>
                <dd>
                  {blockers.length === 0 ? (
                    "Nenhum bloqueio"
                  ) : (
                    <ul>
                      {blockers.map((code) => (
                        <li key={code}>{translateBlocker(code)}</li>
                      ))}
                    </ul>
                  )}
                </dd>
              </div>
              <div>
                <dt>Seleção</dt>
                <dd>{formatSelection(outcome.selection)}</dd>
              </div>
              <div>
                <dt>Percentual</dt>
                <dd>{formatPercentage(outcome.selection)}</dd>
              </div>
              <div>
                <dt>Execução</dt>
                <dd>Não confirmada · avaliação local sem execução</dd>
              </div>
            </dl>
            {preview && (
              <p>
                <a
                  style={{ color: "var(--accent)" }}
                  href={preview}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Testar destino de {key === "page" ? "página" : "CTA"} em nova
                  aba
                </a>
                <br />
                <code>{preview}</code>
                <br />
                Teste manual no original local. Não registra mitigação.
              </p>
            )}
          </article>
        );
      })}
    </section>
  );
}
