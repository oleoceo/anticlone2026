import { HttpsEditor } from "./https-plan.js";
import { InstallationLink } from "./installation-link.js";
import { InstallationKitPanel } from "./installation-kit.js";
import { InstallationContexts } from "./installation-contexts.js";
import { ProjectActivitySummary } from "./project-activity.js";
import { EndpointEditor } from "./endpoint-editor.js";
import type { VersionReport } from "../admin/version-report.js";
import type {
  Distribution,
  DistributionChange,
} from "../admin/distribution.js";
import type { Activity } from "../admin/inactivity.js";
import { InstallationCoverage } from "./coverage.js";
import { useState } from "react";
import type { Installation, Receipt } from "../admin/installations.js";
import type { ProjectDetails } from "../admin/details.js";

import type { LocalScope } from "../public/session-links.js";

export function Installations({
  labInstallation,
  homologationBinding,
  project,
  csrf,
  busy,
  request,
  run,
  onCreate,
  onVerify,
}: {
  labInstallation?: string;
  homologationBinding?: LocalScope;
  project: ProjectDetails;
  csrf: string;
  busy: boolean;
  request: (path: string, options?: RequestInit) => Promise<unknown>;
  run: (action: () => Promise<void>) => Promise<void>;
  onCreate: (entry: Installation) => void;
  onVerify: (id: string, rows: Receipt[]) => void;
}) {
  const [kitGeneration, setKitGeneration] = useState(0);
  const [kitStatus, setKitStatus] = useState<"idle" | "loaded" | "invalidated">(
    "idle",
  );
  async function readKit(url: string) {
    setKitStatus("idle");
    const result = await request(url);
    setKitStatus("loaded");
    return result;
  }
  function configurationRequest(url: string, options?: RequestInit) {
    // A reload or attempted write can reveal a stale snapshot, even on conflict.
    if (url.endsWith("/endpoints") || url.endsWith("/distribution")) {
      setKitGeneration((value) => value + 1);
      setKitStatus((previous) =>
        previous === "loaded" ? "invalidated" : previous,
      );
    }
    return request(url, options);
  }
  const [key, setKey] = useState("");
  const [check, setCheck] = useState<{ id: string; rows: Receipt[] } | null>(
    null,
  );
  const binding =
    !project.archived &&
    homologationBinding?.project === project.id &&
    homologationBinding.original === project.originalOrigin
      ? homologationBinding
      : undefined;
  const path = "/projects/" + project.id + "/installations";
  return (
    <section aria-label="Instalações do projeto">
      <div className="row">
        <h2 tabIndex={-1} id="section-installations">
          Instalações
        </h2>
        {!project.archived && !key && (
          <button disabled={busy} onClick={() => setKey(crypto.randomUUID())}>
            Nova instalação
          </button>
        )}
      </div>
      {!project.archived &&
        !project.installations.some((item) => item.id === labInstallation) && (
          <p>
            Este projeto não está vinculado ao laboratório ativo. Criar uma
            instalação não libera o kit nem a detecção de links. Você pode
            configurar os CTAs manualmente em Conversões.
          </p>
        )}
      <ProjectActivitySummary
        empty={project.installations.length === 0}
        key={project.id + "-" + project.installations.length}
        path={path + "/activity"}
        busy={busy}
        request={request}
        run={run}
      />
      {!project.archived && key && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const name = String(
              new FormData(event.currentTarget).get("name"),
            ).trim();
            if ([...name].length > 80) {
              event.currentTarget.querySelector("input")?.focus();
              return;
            }
            void run(async () => {
              const entry = (await request(path, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "X-CSRF-Token": csrf,
                },
                body: JSON.stringify({
                  requestId: key,
                  name: name || undefined,
                }),
              })) as Installation;
              onCreate(entry);
              setKey("");
            });
          }}
        >
          <label>
            Nome da instalação (opcional)
            <input
              name="name"
              disabled={busy}
              placeholder="Ex. Página da oferta"
              onInput={(e) =>
                e.currentTarget.setCustomValidity(
                  [...e.currentTarget.value.trim()].length > 80
                    ? "Use até 80 caracteres."
                    : "",
                )
              }
            />
          </label>
          <p>
            O cadastro gera um identificador local. Nenhum script é instalado na
            página.
          </p>
          <div className="row">
            <button disabled={busy} type="button" onClick={() => setKey("")}>
              Cancelar
            </button>
            <button disabled={busy} className="primary">
              Criar instalação
            </button>
          </div>
        </form>
      )}
      {project.installations.length > 0 && (
        <p>
          Cobertura pelos últimos recebimentos em UTC. Completa indica registros
          de Runtime e Legacy, sem comprovar disponibilidade atual.
        </p>
      )}
      {project.installations.map((i) => (
        <article className="install-entry" key={i.id}>
          <strong>{i.name || "Instalação sem nome"}</strong>
          <code>{i.id}</code>
          <InstallationLink
            linked={labInstallation === i.id}
            archived={project.archived}
          />
          {binding?.installation === i.id && (
            <section
              className="https-saved"
              aria-label="Vínculo de homologação HTTPS"
            >
              <h3>Vínculo de homologação HTTPS</h3>
              <dl>
                <div>
                  <dt>Projeto</dt>
                  <dd>{binding.project}</dd>
                </div>
                <div>
                  <dt>Instalação</dt>
                  <dd>{binding.installation}</dd>
                </div>
                <div>
                  <dt>Origem original</dt>
                  <dd>{binding.original}</dd>
                </div>
                <div>
                  <dt>Origem da cópia</dt>
                  <dd>{binding.copy}</dd>
                </div>
              </dl>
              <p>
                Vínculo configurado para homologação. A ativação continua
                pendente.
              </p>
            </section>
          )}
          <div className="setup-stage">
            <h3>Destinos e versões</h3>
            <HttpsEditor
              key={i.id}
              path={path + "/" + i.id + "/endpoints/https-plan"}
              archived={project.archived}
              csrf={csrf}
              busy={busy}
              request={request}
              run={run}
            />
            <div className="setup-actions">
              {labInstallation === i.id && (
                <EndpointEditor
                  path={path + "/" + i.id + "/endpoints"}
                  archived={project.archived}
                  csrf={csrf}
                  busy={busy}
                  run={run}
                  request={configurationRequest}
                />
              )}
              {labInstallation === i.id && (
                <DistributionEditor
                  path={path + "/" + i.id + "/distribution"}
                  archived={project.archived}
                  csrf={csrf}
                  busy={busy}
                  run={run}
                  request={configurationRequest}
                />
              )}
            </div>
          </div>
          {labInstallation === i.id && !project.archived && (
            <>
              <div role="status">
                {kitStatus === "invalidated" &&
                  "Kit anterior removido. Gere o kit novamente para conferir as configurações salvas."}
              </div>
              <InstallationKitPanel
                key={kitGeneration}
                path={path + "/" + i.id + "/kit"}
                busy={busy}
                run={run}
                request={readKit}
              />
            </>
          )}
          <div className="setup-stage">
            <h3>Verificação da instalação</h3>
            <InstallationCoverage
              runtimeAt={i.runtimeAt}
              legacyAt={i.legacyAt}
            />
            <p>
              Runtime {i.runtime} · Legacy {i.legacy}
            </p>
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  setCheck(null);
                  const rows = (await request(path + "/" + i.id)) as Receipt[];
                  onVerify(i.id, rows);
                  setCheck({ id: i.id, rows });
                })
              }
            >
              Verificar recebimentos
            </button>
          </div>
          <InstallationContexts
            path={path + "/" + i.id + "/contexts"}
            busy={busy}
            request={request}
            run={run}
          />
          <ActivityCheck
            path={path + "/" + i.id + "/activity"}
            busy={busy}
            request={request}
            run={run}
          />
          {check?.id === i.id && (
            <div aria-live="polite">
              <h3>Último recebimento por fonte</h3>
              {["runtime", "legacy"].map((source) => {
                const row = check.rows.find((item) => item.source === source);
                return (
                  <p key={source}>
                    {source === "legacy" ? "Legacy" : "Runtime"} ·{" "}
                    {row ? (
                      <>
                        {row.version ? "v" + row.version : "Versão ausente"} ·{" "}
                        {row.receivedAt.replace("T", " ").replace("Z", " UTC")}
                        <br />
                        {row.origin ?? "Origem indisponível"}
                      </>
                    ) : (
                      "Sem registro"
                    )}
                  </p>
                );
              })}
            </div>
          )}
        </article>
      ))}
    </section>
  );
}

function ActivityCheck({
  path,
  busy,
  request,
  run,
}: {
  path: string;
  busy: boolean;
  request: (path: string) => Promise<unknown>;
  run: (action: () => Promise<void>) => Promise<void>;
}) {
  const [hours, setHours] = useState("24");
  const [result, setResult] = useState<Activity | null>(null);
  const timestamp = (iso: string) => iso.replace("T", " ").replace("Z", " UTC");
  return (
    <div>
      <div className="range">
        <label>
          Janela de atividade
          <select
            disabled={busy}
            value={hours}
            onChange={(e) => {
              setHours(e.target.value);
              setResult(null);
            }}
          >
            <option value="1">Última hora</option>
            <option value="24">Últimas 24 horas</option>
            <option value="168">Últimos 7 dias</option>
          </select>
        </label>
        <button
          disabled={busy}
          onClick={() =>
            run(async () => {
              setResult(null);
              setResult((await request(path + "?hours=" + hours)) as Activity);
            })
          }
        >
          Consultar atividade
        </button>
      </div>
      {result && (
        <div aria-live="polite">
          <h3>
            {result.state === "recent"
              ? "Comunicação recente"
              : result.state === "inactive"
                ? "Inativa na janela"
                : "Sem histórico disponível"}
          </h3>
          <p>Consulta em {timestamp(result.checkedAt)}</p>
          {(["runtime", "legacy"] as const).map((source) => {
            const latest =
              result[source === "runtime" ? "runtimeAt" : "legacyAt"];
            const recent =
              result[source === "runtime" ? "runtimeRecent" : "legacyRecent"];
            return (
              <p key={source}>
                {source === "runtime" ? "Runtime" : "Legacy"} ·{" "}
                {latest
                  ? (recent ? "Na janela" : "Antes da janela") +
                    " · " +
                    timestamp(latest)
                  : "Sem dados retidos"}
              </p>
            );
          })}
          <p>
            A falta de eventos pode indicar ausência de visitas. A consulta não
            verifica se a página está no ar.
          </p>
        </div>
      )}
    </div>
  );
}

function DistributionEditor({
  path,
  archived,
  csrf,
  busy,
  run,
  request,
}: {
  path: string;
  archived: boolean;
  csrf: string;
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
  request: (path: string, options?: RequestInit) => Promise<unknown>;
}) {
  const [report, setReport] = useState<VersionReport | null>(null);
  const [history, setHistory] = useState<DistributionChange[] | null>(null);
  const [draft, setDraft] = useState<Distribution | null>(null);
  const [saved, setSaved] = useState(false);
  return (
    <section aria-label="Distribuição do laboratório">
      <button
        disabled={busy}
        onClick={() =>
          run(async () => {
            setSaved(false);
            setReport(null);
            setHistory(null);
            setDraft((await request(path)) as Distribution);
          })
        }
      >
        {draft ? "Recarregar versões" : "Ver versões"}
      </button>
      {draft && (
        <>
          <p>
            As duas páginas do laboratório usarão estas versões no próximo
            carregamento. O alias acompanha a versão atual. A versão 1.0.0 omite
            o caminho, por isso autorizações por caminho não se aplicam aos
            eventos dessa fonte.
          </p>
          <div className="range">
            {(["bootstrap", "legacy"] as const).map((part) => (
              <label key={part}>
                {part === "bootstrap"
                  ? "Versão do Bootstrap"
                  : "Versão do Legacy"}
                <select
                  disabled={busy || archived}
                  value={draft[part]}
                  onChange={(event) => {
                    setSaved(false);
                    setReport(null);
                    setDraft({ ...draft, [part]: event.target.value });
                  }}
                >
                  <option value="alias">Alias atual</option>
                  <option value="1.1.0">Fixa 1.1.0</option>
                  <option value="1.0.0">Fixa 1.0.0</option>
                </select>
              </label>
            ))}
            {!archived && (
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    setSaved(false);
                    setReport(null);
                    setDraft(
                      (await request(path, {
                        method: "POST",
                        headers: {
                          "Content-Type": "application/json",
                          "X-CSRF-Token": csrf,
                        },
                        body: JSON.stringify(draft),
                      })) as Distribution,
                    );
                    setHistory(null);
                    setSaved(true);
                  })
                }
              >
                Salvar versões
              </button>
            )}
          </div>
          {saved && (
            <p role="status">Versões salvas para os próximos carregamentos.</p>
          )}
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                setReport(null);
                setReport((await request(path + "/report")) as VersionReport);
              })
            }
          >
            Comparar versões recebidas
          </button>
          {report && (
            <div aria-live="polite">
              <h3>Configuração salva e último recebimento</h3>
              <p>
                A comparação usa a configuração salva. Uma diferença pode
                indicar que a página ainda não foi recarregada ou que uma aba
                antiga continua aberta.
              </p>
              {report.revision !== draft.revision && (
                <p role="alert">
                  Outra sessão alterou as versões. Recarregar substitui o
                  rascunho atual.
                </p>
              )}
              {(["runtime", "legacy"] as const).map((source) => {
                const row = report[source];
                return (
                  <div key={source}>
                    <strong>
                      {source === "runtime" ? "Runtime" : "Legacy"} ·{" "}
                      {
                        {
                          match: "Coincide",
                          different: "Versão diferente",
                          unknown: "Sem versão disponível",
                        }[row.state]
                      }
                    </strong>
                    <p>
                      Esperada · {row.expected} · Recebida ·{" "}
                      {row.received ?? "—"}
                    </p>
                    {row.receivedAt && (
                      <p>
                        Recebimento ·{" "}
                        {row.receivedAt.replace("T", " ").replace("Z", " UTC")}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                setHistory(null);
                setHistory(
                  (await request(path + "/history")) as DistributionChange[],
                );
              })
            }
          >
            {history
              ? "Atualizar histórico de versões"
              : "Ver histórico de versões"}
          </button>
          {history && (
            <section aria-label="Histórico de versões" aria-live="polite">
              <h3>Últimas 25 alterações</h3>
              {!history.length && <p>Nenhuma mudança registrada.</p>}
              {history.map((change) => (
                <article key={change.revision}>
                  <small>
                    {change.changedAt.replace("T", " ").replace("Z", " UTC")}
                  </small>
                  {(["bootstrap", "legacy"] as const).map(
                    (part) =>
                      change.previous[part] !== change.current[part] && (
                        <p key={part}>
                          {part === "bootstrap" ? "Bootstrap" : "Legacy"} ·{" "}
                          {change.previous[part]} → {change.current[part]}
                        </p>
                      ),
                  )}
                </article>
              ))}
            </section>
          )}
        </>
      )}
    </section>
  );
}
