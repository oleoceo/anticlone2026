import {
  destinationPath,
  isPageDestination,
} from "../../packages/policies/checkout.js";
import type { ProjectPercentages } from "../admin/project-percentages.js";
import {
  parsePercentages,
  type Percentages,
} from "../../packages/analytics/percentages.js";
import { PercentageFields } from "./percentage-fields.js";
import "./redirects.css";
import { useEffect, useRef, useState } from "react";
import type { ProjectPolicies } from "../admin/project-policies.js";

export class StalePolicies extends Error {}

type PolicySet = ProjectPolicies["policies"];
type PolicyKey = keyof PolicySet;
type Rule = PolicySet["page"];

type HistoryEntry = ProjectPolicies["history"][number];

type Props = {
  originalOrigin: string;
  projectId: string;
  active: boolean;
  openLinks: () => void;
  archived: boolean;
  csrf: string;
  busy: boolean;
  request: (path: string, options?: RequestInit) => Promise<unknown>;
  run: (action: () => Promise<void>) => Promise<void>;
};

function parseRule(value: unknown): Rule {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Configuração de políticas inválida.");
  }
  const row = value as Record<string, unknown>;
  const { enabled, paused, destination } = row;
  if (
    typeof enabled !== "boolean" ||
    typeof paused !== "boolean" ||
    (destination !== null && !isPageDestination(destination)) ||
    (enabled && destination === null)
  ) {
    throw new Error("Configuração de políticas inválida.");
  }
  return { enabled, paused, destination };
}

function parsePolicySet(value: unknown): PolicySet {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Configuração de políticas inválida.");
  }
  const row = value as Record<string, unknown>;
  return {
    page: parseRule(row.page),
    conversion: parseRule(row.conversion),
  };
}

function parseUtc(value: string): string | null {
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function formatUtc(iso: string): string {
  return iso.replace("T", " ").replace("Z", " UTC");
}

function parseHistory(value: unknown): HistoryEntry[] {
  if (!Array.isArray(value)) {
    throw new Error("Configuração de políticas inválida.");
  }
  return value.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error("Configuração de políticas inválida.");
    }
    const row = item as Record<string, unknown>;
    const { revision, changedAt, policies } = row;
    if (
      typeof revision !== "string" ||
      !revision.trim() ||
      typeof changedAt !== "string" ||
      parseUtc(changedAt) === null
    ) {
      throw new Error("Configuração de políticas inválida.");
    }
    return {
      revision,
      changedAt,
      policies: parsePolicySet(policies),
    };
  });
}

function parseProjectPolicies(value: unknown): ProjectPolicies {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Configuração de políticas inválida.");
  }
  const row = value as Record<string, unknown>;
  if (typeof row.revision !== "string" || !row.revision.trim()) {
    throw new Error("Configuração de políticas inválida.");
  }
  return {
    revision: row.revision,
    policies: parsePolicySet(row.policies),
    history: parseHistory(row.history),
  };
}

function sameRule(a: Rule, b: Rule): boolean {
  return (
    a.enabled === b.enabled &&
    a.paused === b.paused &&
    a.destination === b.destination
  );
}

function describeRule(rule: Rule, action: PolicyKey): string {
  const enabled =
    action === "page"
      ? rule.enabled
        ? "Habilitada"
        : "Desabilitada"
      : rule.enabled
        ? "Habilitado"
        : "Desabilitado";
  const paused =
    action === "page"
      ? rule.paused
        ? "Pausada"
        : "Sem pausa"
      : rule.paused
        ? "Pausado"
        : "Sem pausa";
  const destination =
    action === "conversion"
      ? "Destino por link"
      : rule.destination
        ? "Destino " + rule.destination
        : "Sem destino";
  return `${enabled} · ${paused} · ${destination}`;
}

type Settings = { config: ProjectPolicies; traffic: ProjectPercentages };
function readSettings({ config, traffic }: Settings): Settings {
  if (!traffic?.revision) throw Error("Tráfego indisponível");
  return {
    config: parseProjectPolicies(config),
    traffic: {
      revision: traffic.revision,
      percentages: parsePercentages(traffic.percentages),
    },
  };
}

export function PolicyEditor({
  originalOrigin,
  active,
  openLinks,
  projectId,
  archived,
  busy,
  csrf,
  request,
  run,
}: Props) {
  const base = "/projects/" + projectId;
  const [address, setAddress] = useState("");
  const invalidAddress =
    !!address.trim() &&
    !isPageDestination(destinationPath(address, originalOrigin));
  function showAddress(rule: Rule) {
    setAddress(rule.destination ? originalOrigin + rule.destination : "");
  }
  const [saved, setSaved] = useState<Settings | null>(null);
  const [rules, setRules] = useState<PolicySet | null>(null);
  const [rates, setRates] = useState<Percentages | null>(null);
  const [stale, setStale] = useState(false);
  const [notice, setNotice] = useState("");
  const started = useRef(false);
  const [loading, setLoading] = useState(false);
  const status = useRef<HTMLParagraphElement>(null);
  const focus = useRef(false);
  useEffect(() => {
    if (!busy && focus.current) {
      focus.current = false;
      status.current?.focus();
    }
  }, [busy, notice]);
  async function load() {
    setLoading(true);
    setNotice("");
    try {
      const [config, traffic] = await Promise.all([
        request(base + "/policies"),
        request(base + "/percentages"),
      ]);
      const data = readSettings({ config, traffic } as Settings);
      setSaved(data);
      showAddress(data.config.policies.page);
      setRules(data.config.policies);
      setRates(data.traffic.percentages);
      setStale(false);
    } catch {
      setNotice("Não foi possível carregar a proteção. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (active && !started.current) {
      started.current = true;
      void load();
    }
  }, [active]);
  const locked = busy || loading || archived || stale;
  function save(action: PolicyKey) {
    if (
      !saved ||
      !rules ||
      !rates ||
      locked ||
      (action === "page" && invalidAddress)
    )
      return;
    const { enabled, paused } = rules[action];
    const body = JSON.stringify({
      action,
      policyRevision: saved.config.revision,
      percentageRevision: saved.traffic.revision,
      rule: action === "page" ? rules.page : { enabled, paused },
      rates: rates[action],
    });
    void run(async () => {
      setNotice("");
      try {
        const next = readSettings(
          (await request(base + "/redirect", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-CSRF-Token": csrf,
            },
            body,
          })) as Settings,
        );
        setSaved(next);
        if (action === "page") showAddress(next.config.policies.page);
        setRules({ ...rules, [action]: next.config.policies[action] });
        setRates({ ...rates, [action]: next.traffic.percentages[action] });
        setNotice(
          action === "page"
            ? "Redirecionamento de página salvo."
            : "Redirecionamento de CTA salvo.",
        );
      } catch (error) {
        setStale(true);
        setNotice(
          error instanceof StalePolicies
            ? error.message
            : "Gravação não confirmada. Recarregue a proteção.",
        );
      } finally {
        focus.current = true;
      }
    });
  }
  const dirty = (action: PolicyKey) =>
    !!(
      saved &&
      rules &&
      rates &&
      (!sameRule(saved.config.policies[action], rules[action]) ||
        JSON.stringify(saved.traffic.percentages[action]) !==
          JSON.stringify(rates[action]))
    );
  return (
    <section className="redirects" aria-label="Redirecionamentos">
      <div className="row">
        <h2>Redirecionamentos</h2>
        <button disabled={busy || loading} onClick={() => void load()}>
          {dirty("page") || dirty("conversion")
            ? "Descartar rascunhos e recarregar"
            : "Recarregar proteção"}
        </button>
      </div>
      <p>
        Escolha o percentual de cada tipo de tráfego. “Não incluir” equivale a
        0%.
      </p>
      {archived && (
        <p>Projeto arquivado. Configurações somente para leitura.</p>
      )}
      <p role="status" ref={status} tabIndex={-1}>
        {loading ? "Carregando proteção…" : notice}
      </p>
      {saved && rules && rates && (
        <>
          <div className="redirect-grid">
            {(["page", "conversion"] as const).map((action) => {
              const page = action === "page",
                label = page ? "página" : "CTA",
                rule = rules[action];
              const patch = (change: Partial<Rule>) => {
                setNotice("");
                setRules({ ...rules, [action]: { ...rule, ...change } });
              };
              const missing =
                page && (invalidAddress || (rule.enabled && !rule.destination));
              const empty = Object.values(rates[action]).every((v) => v === 0);
              const title = "Redirecionamento de " + label;
              return (
                <section
                  key={action}
                  className="redirect-card"
                  aria-label={title}
                >
                  <small>{page ? "NA VISITA" : "NO CLIQUE"}</small>
                  <h3>{title}</h3>
                  <p>
                    {page
                      ? "Leva a visita à página escolhida no site original."
                      : "Cada link da página pode levar a uma oferta diferente."}
                  </p>
                  <div className="redirect-switches">
                    <label>
                      <input
                        type="checkbox"
                        disabled={locked}
                        checked={rule.enabled}
                        onChange={(e) => patch({ enabled: e.target.checked })}
                      />{" "}
                      Habilitar {label}
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        disabled={locked}
                        checked={rule.paused}
                        onChange={(e) => patch({ paused: e.target.checked })}
                      />{" "}
                      Pausar {label}
                    </label>
                  </div>
                  <div className="redirect-target">
                    {page ? (
                      <>
                        <label>
                          Destino da página
                          <input
                            disabled={locked}
                            value={address}
                            placeholder={
                              originalOrigin + "/pagina/black-friday"
                            }
                            aria-invalid={invalidAddress}
                            aria-describedby="page-url-help"
                            onChange={(e) => {
                              setAddress(e.target.value);
                              const path = destinationPath(
                                e.target.value,
                                originalOrigin,
                              );
                              patch({
                                destination: isPageDestination(path)
                                  ? path
                                  : null,
                              });
                            }}
                          />
                        </label>
                        <small id="page-url-help">
                          Cole a URL de {originalOrigin} ou digite /, /vendas ou
                          /pagina/black-friday. Personalize o nome após
                          /pagina/.
                        </small>
                      </>
                    ) : (
                      <>
                        <span>Destinos por página e link</span>
                        <button disabled={busy} onClick={openLinks}>
                          Configurar links de CTA →
                        </button>
                      </>
                    )}
                  </div>
                  <PercentageFields
                    only={action}
                    disabled={locked}
                    value={rates}
                    onChange={(v) => {
                      setRates(v);
                      setNotice("");
                    }}
                  />
                  <p className={missing ? "warning" : ""}>
                    {missing
                      ? "Informe um destino válido no site original."
                      : !rule.enabled
                        ? "Desativado"
                        : rule.paused
                          ? "Pausado"
                          : empty
                            ? "Nenhum tráfego incluído."
                            : page
                              ? "Habilitado"
                              : "Habilitado para links mapeados"}
                    {dirty(action) ? " · Alterações não salvas" : ""}
                  </p>
                  {!archived && (
                    <button
                      className="primary"
                      disabled={locked || missing || !dirty(action)}
                      onClick={() => save(action)}
                    >
                      Salvar {label}
                    </button>
                  )}
                </section>
              );
            })}
          </div>
          <details className="redirect-history">
            <summary>Histórico de políticas</summary>
            <p>
              Até 25 alterações de estado e destino em UTC. Percentuais não
              fazem parte deste histórico.
            </p>
            {!saved.config.history.length && (
              <p>Nenhuma gravação registrada.</p>
            )}
            {saved.config.history.map((entry) => (
              <article key={entry.revision}>
                <time dateTime={entry.changedAt}>
                  {formatUtc(entry.changedAt)}
                </time>
                <p>Página · {describeRule(entry.policies.page, "page")}</p>
                <p>
                  CTA · {describeRule(entry.policies.conversion, "conversion")}
                </p>
                <code>Revisão · {entry.revision}</code>
              </article>
            ))}
          </details>
        </>
      )}
    </section>
  );
}
