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

function parseKit(data: unknown): InstallationKit {
  const message = "Kit de instalação inválido.";
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(message);
  }
  const row = data as Record<string, unknown>;
  const {
    projectId,
    installationId,
    distributionRevision,
    endpointRevision,
    mode,
    bootstrap,
    legacy,
  } = row;
  if (
    !nonEmptyString(projectId) ||
    !nonEmptyString(installationId) ||
    !nonEmptyString(distributionRevision) ||
    !nonEmptyString(endpointRevision) ||
    (mode !== "shared" && mode !== "individual") ||
    !nonEmptyString(bootstrap) ||
    !nonEmptyString(legacy)
  ) {
    throw new Error(message);
  }
  return {
    projectId,
    installationId,
    distributionRevision,
    endpointRevision,
    mode,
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
      const next = parseKit(await request(targetPath));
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
    const text = part === "bootstrap" ? kit.bootstrap : kit.legacy;
    const label = part === "bootstrap" ? "Bootstrap" : "Legacy";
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
    <section aria-label="Kit de instalação">
      <button type="button" disabled={busy} onClick={load}>
        {kit ? "Atualizar kit" : "Gerar kit"}
      </button>
      {kit && (
        <>
          <h3>Kit de instalação</h3>
          <p>
            Use os dois blocos somente na página manual do laboratório local (
            <code>?mode=manual</code>), antes de <code>&lt;/body&gt;</code>.
            Eles usam as configurações salvas desta instalação. Gere o kit
            novamente após mudanças ou reinício do laboratório.
          </p>
          <p>
            Copiar não executa os blocos. Depois de abrir a página com os
            blocos, use “Verificar recebimentos” para conferir cada fonte.
          </p>
          <dl className="receipts">
            <div>
              <dt>Modo de endpoints</dt>
              <dd>{MODE_LABELS[kit.mode]}</dd>
            </div>
            <div>
              <dt>Revisão de versões</dt>
              <dd>{kit.distributionRevision}</dd>
            </div>
            <div>
              <dt>Revisão de endpoints</dt>
              <dd>{kit.endpointRevision}</dd>
            </div>
          </dl>
          <article>
            <h4>Bootstrap (Runtime)</h4>
            <label htmlFor={prefix + "-bootstrap"}>Bloco Bootstrap</label>
            <textarea
              id={prefix + "-bootstrap"}
              ref={bootstrapRef}
              readOnly
              spellCheck={false}
              rows={5}
              value={kit.bootstrap}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void copyBlock("bootstrap")}
            >
              Copiar Bootstrap
            </button>
            <div aria-live="polite">
              {feedback?.part === "bootstrap" && (
                <p
                  role="status"
                  className={feedback.ok ? undefined : "warning"}
                >
                  {feedback.text}
                </p>
              )}
            </div>
          </article>
          <article>
            <h4>Legacy</h4>
            <label htmlFor={prefix + "-legacy"}>Bloco Legacy</label>
            <textarea
              id={prefix + "-legacy"}
              ref={legacyRef}
              readOnly
              spellCheck={false}
              rows={5}
              value={kit.legacy}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void copyBlock("legacy")}
            >
              Copiar Legacy
            </button>
            <div aria-live="polite">
              {feedback?.part === "legacy" && (
                <p
                  role="status"
                  className={feedback.ok ? undefined : "warning"}
                >
                  {feedback.text}
                </p>
              )}
            </div>
          </article>
        </>
      )}
    </section>
  );
}
