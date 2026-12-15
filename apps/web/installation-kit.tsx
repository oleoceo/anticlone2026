import { visitBlock } from "../../packages/lab/visit-module.js";
import "./installation-kit.css";
import { useId, useRef, useState } from "react";
import type { InstallationKit } from "../lab/kit.js";

const MODE_LABELS: Record<InstallationKit["mode"], string> = {
  shared: "Compartilhado",
  individual: "Individual",
};

type BlockPart = "bootstrap" | "legacy";

type CopyFeedback = {
  path: string;
  part: BlockPart;
  ok: boolean;
  text: string;
};

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validTarget(
  value: unknown,
  block: string,
): value is InstallationKit["targets"]["legacy"] {
  if (
    !value ||
    typeof value !== "object" ||
    !("selection" in value) ||
    !("url" in value)
  )
    return false;
  return (
    (value.selection === "default" || value.selection === "alternate") &&
    typeof value.url === "string" &&
    /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/(?:events|v1\/observations)$/.test(
      value.url,
    ) &&
    block.includes(JSON.stringify(value.url))
  );
}
async function parseKit(data: unknown): Promise<InstallationKit> {
  const message = "Kit de instalação inválido.";
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(message);
  }
  const row = data as Record<string, unknown>;
  const {
    compact,
    releases,
    projectId,
    installationId,
    distributionRevision,
    endpointRevision,
    mode,
    targets,
    bootstrap,
    legacy,
  } = row;
  if (
    !compact ||
    typeof compact !== "object" ||
    !("bootstrap" in compact) ||
    !("legacy" in compact) ||
    !nonEmptyString(compact.bootstrap) ||
    !nonEmptyString(compact.legacy) ||
    !releases ||
    typeof releases !== "object" ||
    !("bootstrap" in releases) ||
    !("legacy" in releases) ||
    !nonEmptyString(releases.bootstrap) ||
    !nonEmptyString(releases.legacy) ||
    !nonEmptyString(projectId) ||
    !nonEmptyString(installationId) ||
    !nonEmptyString(distributionRevision) ||
    !nonEmptyString(endpointRevision) ||
    (mode !== "shared" && mode !== "individual") ||
    !nonEmptyString(bootstrap) ||
    !nonEmptyString(legacy) ||
    !targets ||
    typeof targets !== "object" ||
    !("bootstrap" in targets) ||
    !("legacy" in targets) ||
    !validTarget(targets.bootstrap, bootstrap) ||
    !validTarget(targets.legacy, legacy) ||
    compact.bootstrap !==
      (await visitBlock(
        installationId,
        "bootstrap",
        releases.bootstrap,
        targets.bootstrap.selection,
        targets.bootstrap.url,
      )) ||
    compact.legacy !==
      (await visitBlock(
        installationId,
        "legacy",
        releases.legacy,
        targets.legacy.selection,
        targets.legacy.url,
      )) ||
    (mode === "shared" &&
      (targets.bootstrap.selection !== targets.legacy.selection ||
        new URL(targets.bootstrap.url).origin !==
          new URL(targets.legacy.url).origin))
  ) {
    throw new Error(message);
  }
  return {
    compact: { bootstrap: compact.bootstrap, legacy: compact.legacy },
    releases: { bootstrap: releases.bootstrap, legacy: releases.legacy },
    projectId,
    installationId,
    distributionRevision,
    endpointRevision,
    mode,
    targets: { bootstrap: targets.bootstrap, legacy: targets.legacy },
    bootstrap,
    legacy,
  };
}

export function InstallationKitPanel({
  path,
  busy,
  request,
  run,
}: {
  path: string;
  busy: boolean;
  request: (path: string, options?: RequestInit) => Promise<unknown>;
  run: (action: () => Promise<void>) => Promise<void>;
}) {
  const prefix = useId();
  const [state, setState] = useState<{
    path: string;
    kit: InstallationKit;
  } | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<CopyFeedback | null>(null);
  const bootstrapRef = useRef<HTMLTextAreaElement | null>(null);
  const legacyRef = useRef<HTMLTextAreaElement | null>(null);
  const loadSeq = useRef(0);

  const kit = state?.path === path ? state.kit : null;
  const feedback = kit && copyFeedback?.path === path ? copyFeedback : null;

  function load() {
    const targetPath = path;
    const seq = ++loadSeq.current;
    void run(async () => {
      setState(null);
      setCopyFeedback(null);
      const next = await parseKit(await request(targetPath));
      if (seq !== loadSeq.current) return;
      if (
        targetPath !==
        `/projects/${next.projectId}/installations/${next.installationId}/kit`
      )
        throw Error("O kit recebido não corresponde a esta instalação.");
      setState({ path: targetPath, kit: next });
    });
  }

  async function copyBlock(part: BlockPart) {
    if (!kit) return;
    const targetPath = path;
    const seq = ++loadSeq.current;
    const text = kit.compact[part];
    const label = part === "bootstrap" ? "principal" : "independente";
    const target =
      part === "bootstrap" ? bootstrapRef.current : legacyRef.current;
    setCopyFeedback(null);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard indisponível");
      }
      await navigator.clipboard.writeText(text);
      if (seq !== loadSeq.current) return;
      setCopyFeedback({
        path: targetPath,
        part,
        ok: true,
        text: `Bloco ${label} copiado.`,
      });
    } catch {
      if (seq !== loadSeq.current) return;
      if (target?.isConnected) {
        target.focus();
        target.select();
        target.setSelectionRange(0, text.length);
      }
      setCopyFeedback({
        path: targetPath,
        part,
        ok: false,
        text: `Não foi possível copiar automaticamente. O Bloco ${label} foi selecionado para cópia manual.`,
      });
    }
  }

  return (
    <section className="install-kit" aria-label="Kit de instalação">
      <div className="row">
        <h3>Kit de instalação</h3>
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={load}
        >
          {kit ? "Atualizar kit" : "Gerar kit"}
        </button>
      </div>
      <p>
        <strong>Teste local</strong> · Os scripts registram visitas para
        identificar cópias. Funcionam apenas nas duas páginas do laboratório.
      </p>
      <p>
        Cada bloco já inclui o endereço escolhido. Copie e cole somente o bloco.
      </p>
      {kit && (
        <>
          <p>Modo · {MODE_LABELS[kit.mode]}</p>
          <div className="kit-blocks">
            {(["bootstrap", "legacy"] as const).map((part) => {
              const main = part === "bootstrap";
              const label = main ? "principal" : "independente";
              const target = kit.targets[part];
              return (
                <article
                  key={part}
                  aria-label={main ? "Script principal" : "Script independente"}
                >
                  <h4>{main ? "Script principal" : "Script independente"}</h4>
                  <p>
                    {main
                      ? "Inicia o monitoramento e registra a visita."
                      : "Registra a visita mesmo se o principal não carregar."}
                  </p>
                  <div className="kit-target">
                    <strong>
                      Destino{" "}
                      {target.selection === "alternate"
                        ? "2 · Alternativo"
                        : "1 · Padrão"}
                    </strong>
                    <code>{new URL(target.url).origin}</code>
                  </div>
                  <div className="row">
                    <label htmlFor={prefix + "-" + part}>Bloco {label}</label>
                    <small>
                      {new TextEncoder().encode(kit.compact[part]).length} bytes
                    </small>
                  </div>
                  <textarea
                    id={prefix + "-" + part}
                    ref={main ? bootstrapRef : legacyRef}
                    readOnly
                    spellCheck={false}
                    rows={3}
                    value={kit.compact[part]}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void copyBlock(part)}
                  >
                    Copiar {label}
                  </button>
                  <div aria-live="polite">
                    {feedback?.part === part && (
                      <p
                        role="status"
                        className={feedback.ok ? undefined : "warning"}
                      >
                        {feedback.text}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          <h4>Como conferir a instalação</h4>
          <ol>
            <li>
              Confira o destino de cada bloco. Após alterar as configurações ou
              reiniciar o laboratório, gere o kit novamente.
            </li>
            <li>
              Na página manual do laboratório (<code>?mode=manual</code>), cole
              os blocos antes de <code>&lt;/body&gt;</code>.
            </li>
            <li>
              Abra a página e use “Verificar recebimentos” para conferir as duas
              fontes. Copiar o código não registra visitas.
            </li>
          </ol>
          <details>
            <summary>Detalhes técnicos</summary>
            <dl className="receipts">
              <div>
                <dt>Revisão de versões</dt>
                <dd>{kit.distributionRevision}</dd>
              </div>
              <div>
                <dt>Revisão de endpoints</dt>
                <dd>{kit.endpointRevision}</dd>
              </div>
            </dl>
          </details>
        </>
      )}
    </section>
  );
}
