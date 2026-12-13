import { useState } from "react";
import type { CreatedProject } from "../admin/projects.js";
import {
  formatHundredths,
  parseCommercial,
} from "../../packages/admin/commercial.js";

export function CommercialFields({
  project,
  busy,
}: {
  project?: CreatedProject;
  busy: boolean;
}) {
  return (
    <fieldset disabled={busy}>
      <legend>Parâmetros comerciais opcionais</legend>
      <div className="commercial">
        <label>
          Ticket médio (R$)
          <input
            inputMode="decimal"
            name="ticket"
            placeholder="97,00"
            defaultValue={formatHundredths(project?.ticketCents ?? null)}
          />
        </label>
        <label>
          Taxa de conversão (%)
          <input
            inputMode="decimal"
            name="conversion"
            placeholder="5,00"
            defaultValue={formatHundredths(project?.conversionBps ?? null)}
          />
        </label>
      </div>
      <p>
        Use até duas casas decimais, sem separador de milhar. Ao apagar um valor
        e salvar, você remove a configuração. Zero é um valor válido.
      </p>
    </fieldset>
  );
}
export function validateFields(fields: FormData) {
  const name = String(fields.get("name")).trim();
  if (!name || [...name].length > 80)
    return "Informe um nome de 1 a 80 caracteres.";
  if ([...String(fields.get("description")).trim()].length > 500)
    return "Use até 500 caracteres na descrição.";
  try {
    parseCommercial(fields.get("ticket"), fields.get("conversion"));
  } catch {
    return "Confira o ticket de 0 a 9999999,99 e a taxa de 0 a 100%, com até duas casas decimais.";
  }
}
export function ProjectEditor({
  project,
  busy,
  run,
  save,
  reload,
}: {
  project: CreatedProject;
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
  save: (body: string) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  function finish() {
    setEditing(false);
    setError("");
    setConflict(false);
  }
  if (!project.revision)
    return <p>Atualize o painel para editar este projeto.</p>;
  if (!editing)
    return (
      <>
        <div className="commercial">
          <p>
            Ticket médio
            <br />
            <b>
              {project.ticketCents == null
                ? "Não informado"
                : "R$ " + formatHundredths(project.ticketCents)}
            </b>
          </p>
          <p>
            Taxa de conversão
            <br />
            <b>
              {project.conversionBps == null
                ? "Não informada"
                : formatHundredths(project.conversionBps) + "%"}
            </b>
          </p>
        </div>
        <p className={project.alertsPaused ? "warning" : ""}>
          {project.alertsPaused
            ? "Alertas locais pausados"
            : "Alertas locais ativos"}
        </p>
        <button disabled={busy} onClick={() => setEditing(true)}>
          Editar projeto
        </button>
      </>
    );
  return (
    <form
      aria-label="Editar projeto"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy || conflict) return;
        const fields = new FormData(event.currentTarget);
        const message = validateFields(fields);
        if (message) {
          setError(message);
          return;
        }
        setError("");
        void run(async () => {
          try {
            await save(
              JSON.stringify({
                ...Object.fromEntries(fields),
                alertsPaused: fields.has("alertsPaused"),
                revision: project.revision,
              }),
            );
            finish();
          } catch (err) {
            if (err instanceof EditConflict) {
              setConflict(true);
              setError(
                "Outra edição foi salva. Copie seu rascunho antes de carregar a versão atual.",
              );
            } else
              setError(
                err instanceof TypeError
                  ? "Serviço indisponível. Tente novamente."
                  : (err as Error).message,
              );
          }
        });
      }}
    >
      <label>
        Nome do projeto
        <input
          name="name"
          disabled={busy}
          defaultValue={project.name}
          required
        />
      </label>
      <label>
        Descrição (opcional, até 500 caracteres)
        <textarea
          name="description"
          rows={3}
          disabled={busy}
          defaultValue={project.description ?? ""}
        />
      </label>
      <CommercialFields busy={busy} project={project} />
      <label>
        <input
          type="checkbox"
          name="alertsPaused"
          defaultChecked={project.alertsPaused}
          disabled={busy}
        />{" "}
        Pausar alertas locais
      </label>
      <p>
        Os incidentes continuam registrados. Não há envio retroativo para
        incidentes abertos durante a pausa. A fila anterior volta a ser
        processada ao reativar. Envios já iniciados podem terminar.
      </p>
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
      <div className="row">
        <button type="button" disabled={busy} onClick={finish}>
          Cancelar
        </button>
        {conflict ? (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await reload();
                finish();
              })
            }
          >
            Descartar rascunho e recarregar
          </button>
        ) : (
          <button className="primary" disabled={busy}>
            Salvar alterações
          </button>
        )}
      </div>
    </form>
  );
}
export class EditConflict extends Error {}
