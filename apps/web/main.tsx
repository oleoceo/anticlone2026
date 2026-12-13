import {
  ProjectEditor,
  EditConflict,
  CommercialFields,
  validateFields,
} from "./project-editor.js";
import { normalizeLabOrigin } from "../../packages/admin/project-form.js";
import { Dashboard } from "./dashboard.js";
import { NotificationPanel } from "./notifications.js";
import { EndpointPanel } from "./endpoints.js";
import { Installations } from "./installations.js";
import { ProjectActivity } from "./activity.js";
import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import type { Project, CreatedProject } from "../admin/projects.js";
import type { ProjectDetails } from "../admin/details.js";
import "./style.css";

type Report = {
  recipient: string;
  csrf: string;
  data: {
    sources: { source: string; version: string; total: number }[];
    incidents: { id: string; delivery: string }[];
  };
};
const json = { "Content-Type": "application/json" };

function projectOrder(a: Project, b: Project) {
  return a.name.localeCompare(b.name, "pt-BR") || a.id.localeCompare(b.id);
}
function Admin() {
  const [report, setReport] = useState<Report | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selected, setSelected] = useState<ProjectDetails | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const [diagnosis, setDiagnosis] = useState(false);

  function clear() {
    setReport(null);
    setSelected(null);
    setProjects([]);
    setCreating(false);
    setDiagnosis(false);
  }
  async function request(path: string, options?: RequestInit) {
    const res = await fetch(path, options);
    if (res.status === 401) {
      clear();
      throw Error(
        path === "/session"
          ? "Chave recusada"
          : "Sessão expirada. Entre novamente.",
      );
    }
    if (res.status === 409 && path.endsWith("/edit")) throw new EditConflict();
    if (res.status === 409)
      throw Error(
        "A solicitação já foi registrada com outro nome. Atualize o projeto.",
      );
    if (res.status === 400 && path.endsWith("/installations"))
      throw Error("Confira o nome da instalação e tente novamente.");
    if (res.status === 400)
      throw Error(
        "Confira o nome, a origem local e a descrição de até 500 caracteres.",
      );
    if (res.status === 429)
      throw Error("Limite de tentativas atingido. Aguarde um minuto.");
    if (res.status === 503 && path === "/lab/notifications/test")
      throw Error("O coletor SMTP local não confirmou o recebimento.");
    if (!res.ok) throw Error("Não foi possível concluir a operação.");
    if (res.status !== 204) return res.json();
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (err) {
      setMessage(
        err instanceof TypeError
          ? "Serviço indisponível"
          : (err as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }
  async function load() {
    const response = await fetch("/report");
    if (response.status === 401) {
      clear();
      return false;
    }
    if (!response.ok) throw Error("Serviço indisponível");
    const data = await response.json();
    setProjects((await request("/projects")).sort(projectOrder));
    setReport(data);
    return true;
  }
  useEffect(() => {
    void run(async () => {
      await load();
    });
  }, []);
  function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const key = new FormData(e.currentTarget).get("key");
    e.currentTarget.reset();
    void run(async () => {
      await request("/session", {
        method: "POST",
        headers: json,
        body: JSON.stringify({ key }),
      });
      await load();
    });
  }
  function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    try {
      fields.set(
        "originalOrigin",
        normalizeLabOrigin(String(fields.get("originalOrigin"))),
      );
    } catch {
      setMessage("Confira a origem local e a porta.");
      return;
    }
    const invalid = validateFields(fields);
    if (invalid) {
      setMessage(invalid);
      return;
    }
    const body = JSON.stringify(Object.fromEntries(fields));
    void run(async () => {
      const saved: CreatedProject = await request("/projects", {
        method: "POST",
        headers: { ...json, "X-CSRF-Token": report!.csrf },
        body,
      });
      setProjects((prev) =>
        [
          ...prev,
          {
            id: saved.id,
            name: saved.name,
            originalOrigin: saved.originalOrigin,
          },
        ].sort(projectOrder),
      );
      setSelected({ ...saved, installations: [] });
      setCreating(false);
      setMessage("Projeto cadastrado.");
    });
  }
  function reflectEdit(saved: CreatedProject) {
    setProjects((prev) =>
      prev
        .map((p) => (p.id === saved.id ? { ...p, name: saved.name } : p))
        .sort(projectOrder),
    );
    setSelected((prev) =>
      prev?.id === saved.id ? { ...prev, ...saved } : prev,
    );
  }
  const back = () => {
    setSelected(null);
    setCreating(false);
    setDiagnosis(false);
    setMessage("");
  };
  return (
    <>
      <header>
        <div>
          <strong>
            Anti<span>Clone</span>
          </strong>
          <small>LABORATÓRIO</small>
        </div>
        {report && (
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                await request("/logout", {
                  method: "POST",
                  headers: { "X-CSRF-Token": report.csrf },
                });
                clear();
              })
            }
          >
            Sair
          </button>
        )}
      </header>
      <main className={report ? "" : "login"}>
        {!report ? (
          <form onSubmit={login}>
            <h1>Acesso privado</h1>
            <p>Use a chave temporária deste laboratório.</p>
            <label>
              Chave local
              <input name="key" type="password" required autoComplete="off" />
            </label>
            <button className="primary" disabled={busy}>
              Entrar
            </button>
          </form>
        ) : (
          <>
            <nav>
              <button disabled={busy} aria-pressed={!diagnosis} onClick={back}>
                Meus projetos
              </button>
              <button
                disabled={busy}
                aria-pressed={diagnosis}
                onClick={() =>
                  run(async () => {
                    if (await load()) setDiagnosis(true);
                  })
                }
              >
                Diagnóstico da cópia
              </button>
            </nav>
            {diagnosis ? (
              <>
                <h1>Diagnóstico da cópia</h1>
                <p>Dados sintéticos do laboratório inicial</p>
                <NotificationPanel
                  busy={busy}
                  run={run}
                  recipient={report.recipient}
                  send={() =>
                    request("/lab/notifications/test", {
                      method: "POST",
                      headers: { "X-CSRF-Token": report.csrf },
                    })
                  }
                />
                <EndpointPanel
                  busy={busy}
                  run={run}
                  inspect={() =>
                    request("/lab/endpoints", {
                      method: "POST",
                      headers: { "X-CSRF-Token": report.csrf },
                    })
                  }
                />
                {report.data.sources.map((s) => (
                  <article key={s.source}>
                    {s.source} · v{s.version} · {s.total} registros
                  </article>
                ))}
                {report.data.incidents.length === 0 && (
                  <p>Nenhum incidente registrado.</p>
                )}
                {report.data.incidents.map((i) => (
                  <article key={i.id}>
                    {i.delivery}
                    <code>{i.id}</code>
                  </article>
                ))}
              </>
            ) : creating ? (
              <form onSubmit={create}>
                <h1>Novo projeto</h1>
                <label>
                  Nome do projeto
                  <input
                    name="name"
                    required
                    placeholder="Ex. Oferta de verão"
                  />
                </label>
                <label>
                  Origem original
                  <input
                    name="originalOrigin"
                    type="text"
                    inputMode="url"
                    required
                    placeholder="http://127.0.0.1:4330"
                    aria-describedby="hint"
                  />
                </label>
                <p id="hint">
                  Use 127.0.0.1 e uma porta de 1 a 65535, exceto 80. O prefixo
                  http:// e a barra final são opcionais.
                </p>
                <label>
                  Descrição (opcional, até 500 caracteres)
                  <textarea rows={3} name="description" disabled={busy} />
                </label>
                <CommercialFields busy={busy} />
                <div className="row">
                  <button type="button" disabled={busy} onClick={back}>
                    Cancelar
                  </button>
                  <button disabled={busy} className="primary">
                    Cadastrar projeto
                  </button>
                </div>
              </form>
            ) : selected ? (
              <>
                <button disabled={busy} onClick={back}>
                  ← Voltar
                </button>
                <h1>{selected.name}</h1>
                <p>{selected.originalOrigin}</p>
                {selected.description && (
                  <p className="description">{selected.description}</p>
                )}
                <small>ID DO PROJETO</small>
                <code>{selected.id}</code>
                <ProjectEditor
                  key={"edit-" + selected.id}
                  project={selected}
                  busy={busy}
                  run={run}
                  reload={async () =>
                    reflectEdit(await request("/projects/" + selected.id))
                  }
                  save={async (body) => {
                    reflectEdit(
                      await request("/projects/" + selected.id + "/edit", {
                        method: "POST",
                        headers: { ...json, "X-CSRF-Token": report.csrf },
                        body,
                      }),
                    );
                    setMessage("Projeto atualizado.");
                  }}
                />
                <ProjectActivity
                  key={selected.id}
                  projectId={selected.id}
                  busy={busy}
                  run={run}
                  request={request}
                />
                <Installations
                  key={"inst-" + selected.id}
                  project={selected}
                  csrf={report.csrf}
                  busy={busy}
                  request={request}
                  run={run}
                  onVerify={(id, rows) =>
                    setSelected({
                      ...selected,
                      installations: selected.installations.map((item) =>
                        item.id !== id
                          ? item
                          : {
                              ...item,
                              runtimeAt:
                                rows.find((r) => r.source === "runtime")
                                  ?.receivedAt ?? null,
                              legacyAt:
                                rows.find((r) => r.source === "legacy")
                                  ?.receivedAt ?? null,
                              runtime:
                                rows.find((r) => r.source === "runtime")
                                  ?.total ?? 0,
                              legacy:
                                rows.find((r) => r.source === "legacy")
                                  ?.total ?? 0,
                            },
                      ),
                    })
                  }
                  onCreate={(entry) => {
                    setSelected({
                      ...selected,
                      installations: [
                        {
                          id: entry.id,
                          name: entry.name,
                          runtimeAt: null,
                          legacyAt: null,
                          runtime: 0,
                          legacy: 0,
                        },
                        ...selected.installations.filter(
                          (i) => i.id !== entry.id,
                        ),
                      ],
                    });
                    setMessage("Instalação cadastrada.");
                  }}
                />
              </>
            ) : (
              <>
                <div className="row">
                  <h1>Meus projetos</h1>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => {
                      setCreating(true);
                      setMessage("");
                    }}
                  >
                    + Novo projeto
                  </button>
                </div>
                <Dashboard
                  busy={busy}
                  projects={projects}
                  run={run}
                  request={request}
                  open={(id) =>
                    run(async () =>
                      setSelected(await request("/projects/" + id)),
                    )
                  }
                />
                <h2>Projetos cadastrados</h2>
                <p>
                  O cadastro local não instala scripts. Os dados são descartados
                  ao reiniciar o laboratório.
                </p>
                {!projects.length && <p>Nenhum projeto cadastrado.</p>}
                {projects.map((p) => (
                  <button
                    key={p.id}
                    className="project"
                    disabled={busy}
                    onClick={() =>
                      run(async () =>
                        setSelected(await request("/projects/" + p.id)),
                      )
                    }
                  >
                    <span>
                      {p.name}
                      <code>{p.originalOrigin}</code>
                      <code>{p.id}</code>
                    </span>
                    <b aria-hidden>→</b>
                  </button>
                ))}
              </>
            )}
          </>
        )}
        <p role="status">{message || (busy ? "Carregando…" : "")}</p>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Admin />);
