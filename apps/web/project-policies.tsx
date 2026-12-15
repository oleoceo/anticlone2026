import { useEffect, useRef, useState } from "react";
import type { ProjectPolicies } from "../admin/project-policies.js";

export class StalePolicies extends Error {}

type PolicySet = ProjectPolicies["policies"];
type PolicyKey = keyof PolicySet;
type Rule = PolicySet["page"];
type Destination = Exclude<Rule["destination"], null>;
type HistoryEntry = ProjectPolicies["history"][number];

type Props = {
  projectId: string;
  archived: boolean;
  csrf: string;
  busy: boolean;
  request: (path: string, options?: RequestInit) => Promise<ProjectPolicies>;
  run: (action: () => Promise<void>) => Promise<void>;
};

const DESTINATIONS: readonly Destination[] = ["/", "/vendas"];

const SECTIONS: readonly {
  key: PolicyKey;
  legend: string;
  enableLabel: string;
  pauseLabel: string;
  destinationLabel: string;
  missingWarning: string;
}[] = [
  {
    key: "page",
    legend: "Política de página",
    enableLabel: "Habilitar página",
    pauseLabel: "Pausar página",
    destinationLabel: "Destino da página",
    missingWarning:
      "Habilitar página exige escolher um destino da origem original do laboratório.",
  },
  {
    key: "conversion",
    legend: "Política de CTA",
    enableLabel: "Habilitar CTA",
    pauseLabel: "Pausar CTA",
    destinationLabel: "Destino do CTA",
    missingWarning:
      "Habilitar CTA exige escolher um destino da origem original do laboratório.",
  },
];

function isDestination(value: unknown): value is Destination {
  return value === "/" || value === "/vendas";
}

function parseRule(value: unknown): Rule {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Configuração de políticas inválida.");
  }
  const row = value as Record<string, unknown>;
  const { enabled, paused, destination } = row;
  if (
    typeof enabled !== "boolean" ||
    typeof paused !== "boolean" ||
    (destination !== null && !isDestination(destination)) ||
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

function clonePolicies(policies: PolicySet): PolicySet {
  return {
    page: { ...policies.page },
    conversion: { ...policies.conversion },
  };
}

function sameRule(a: Rule, b: Rule): boolean {
  return (
    a.enabled === b.enabled &&
    a.paused === b.paused &&
    a.destination === b.destination
  );
}

function samePolicies(a: PolicySet, b: PolicySet): boolean {
  return sameRule(a.page, b.page) && sameRule(a.conversion, b.conversion);
}

function hasMissingDestination(rule: Rule): boolean {
  return rule.enabled && rule.destination === null;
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
  const destination = rule.destination
    ? "Destino " + rule.destination
    : "Sem destino";
  return `${enabled} · ${paused} · ${destination}`;
}

export function PolicyEditor({
  projectId,
  archived,
  csrf,
  busy,
  request,
  run,
}: Props) {
  const [state, setState] = useState<{
    projectId: string;
    saved: ProjectPolicies;
    draft: PolicySet;
    stale: boolean;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    projectId: string;
    text: string;
  } | null>(null);
  const [statusTick, setStatusTick] = useState(0);
  const activeProjectId = useRef(projectId);
  activeProjectId.current = projectId;
  const status = useRef<HTMLParagraphElement>(null);
  const focus = useRef(false);

  const current = state?.projectId === projectId ? state : null;
  const notice = feedback?.projectId === projectId ? feedback.text : "";

  useEffect(() => {
    if (!busy && focus.current) {
      focus.current = false;
      status.current?.focus();
    }
  }, [busy, notice, statusTick]);

  const dirty =
    current !== null && !samePolicies(current.saved.policies, current.draft);
  const invalid =
    current !== null &&
    (hasMissingDestination(current.draft.page) ||
      hasMissingDestination(current.draft.conversion));
  const locked = archived || (current?.stale ?? false) || busy;

  function patchRule(key: PolicyKey, patch: Partial<Rule>) {
    if (locked || !current) return;
    setFeedback({ projectId, text: "" });
    setState((prev) =>
      prev && prev.projectId === projectId
        ? {
            ...prev,
            draft: {
              ...prev.draft,
              [key]: { ...prev.draft[key], ...patch },
            },
          }
        : prev,
    );
  }

  function update(write: boolean) {
    if (
      busy ||
      (write && (archived || !current || current.stale || !dirty || invalid))
    ) {
      return;
    }
    const requestedId = projectId;
    const payload =
      write && current
        ? JSON.stringify({
            revision: current.saved.revision,
            policies: current.draft,
          })
        : undefined;
    void run(async () => {
      setFeedback({ projectId: requestedId, text: "" });
      try {
        const result = parseProjectPolicies(
          await request(
            "/projects/" + requestedId + "/policies",
            write
              ? {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    "X-CSRF-Token": csrf,
                  },
                  body: payload,
                }
              : undefined,
          ),
        );
        if (activeProjectId.current !== requestedId) return;
        setState({
          projectId: requestedId,
          saved: result,
          draft: clonePolicies(result.policies),
          stale: false,
        });
        setFeedback({
          projectId: requestedId,
          text: write
            ? "Políticas salvas. Configuração salva sem execução."
            : "Políticas carregadas.",
        });
      } catch (error) {
        if (activeProjectId.current !== requestedId) return;
        if (error instanceof StalePolicies) {
          setState((prev) =>
            prev && prev.projectId === requestedId
              ? { ...prev, stale: true }
              : prev,
          );
          setFeedback({ projectId: requestedId, text: error.message });
          return;
        }
        setFeedback({
          projectId: requestedId,
          text: write
            ? "Gravação não confirmada. Confira a mensagem e recarregue as políticas."
            : "Não foi possível carregar as políticas.",
        });
        throw error;
      } finally {
        if (activeProjectId.current === requestedId) {
          focus.current = true;
          setStatusTick((tick) => tick + 1);
        }
      }
    });
  }

  return (
    <section className="activity" aria-label="Políticas de proteção">
      <h2 id="section-policies" tabIndex={-1}>
        Políticas de proteção
      </h2>
      <p>
        Ative a ação e salve. O destino de página pode ser / ou /vendas. Para
        testar uma oferta, configure o checkout na aba Conversões.
      </p>
      <button type="button" disabled={busy} onClick={() => update(false)}>
        {current ? "Recarregar políticas" : "Ver políticas"}
      </button>
      <p ref={status} role="status" tabIndex={-1}>
        {notice}
      </p>
      {current && (
        <>
          <p>
            Configure página e CTA de forma independente. Habilitar uma política
            exige selecionar um destino da origem original do laboratório.
          </p>
          {SECTIONS.map((section) => {
            const rule = current.draft[section.key];
            const missing = hasMissingDestination(rule);
            return (
              <fieldset key={section.key} disabled={locked}>
                <legend>{section.legend}</legend>
                <label>
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    disabled={locked}
                    onChange={(event) => {
                      patchRule(section.key, { enabled: event.target.checked });
                    }}
                  />{" "}
                  {section.enableLabel}
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={rule.paused}
                    disabled={locked}
                    onChange={(event) => {
                      patchRule(section.key, { paused: event.target.checked });
                    }}
                  />{" "}
                  {section.pauseLabel}
                </label>
                <div className="range">
                  <label>
                    {section.destinationLabel}
                    <select
                      disabled={locked}
                      value={rule.destination ?? ""}
                      onChange={(event) => {
                        const raw = event.target.value;
                        patchRule(section.key, {
                          destination: isDestination(raw) ? raw : null,
                        });
                      }}
                    >
                      <option value="">Nenhum destino</option>
                      {DESTINATIONS.map((path) => (
                        <option key={path} value={path}>
                          {path}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {missing && <p className="warning">{section.missingWarning}</p>}
              </fieldset>
            );
          })}
          {dirty && !archived && (
            <p className="warning">
              Alterações não salvas. Recarregar descarta o rascunho.
            </p>
          )}
          {archived ? (
            <p>Projeto arquivado. As políticas estão somente para leitura.</p>
          ) : (
            <button
              type="button"
              disabled={busy || current.stale || !dirty || invalid}
              onClick={() => update(true)}
            >
              Salvar políticas
            </button>
          )}
          <section aria-label="Histórico de políticas">
            <h3>Histórico de políticas</h3>
            <p>Até 25 gravações reais mais recentes em UTC.</p>
            {current.saved.history.length === 0 ? (
              <p>Nenhuma gravação registrada.</p>
            ) : (
              current.saved.history.slice(0, 25).map((entry, index) => {
                const iso = parseUtc(entry.changedAt);
                return (
                  <article key={`${entry.revision}-${index}`}>
                    <small>
                      <time dateTime={iso ?? entry.changedAt}>
                        {iso ? formatUtc(iso) : entry.changedAt}
                      </time>
                    </small>
                    <code>Revisão · {entry.revision}</code>
                    <p>Página · {describeRule(entry.policies.page, "page")}</p>
                    <p>
                      CTA ·{" "}
                      {describeRule(entry.policies.conversion, "conversion")}
                    </p>
                  </article>
                );
              })
            )}
          </section>
        </>
      )}
    </section>
  );
}
