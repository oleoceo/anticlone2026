import { ProjectTabs, type ProjectTab } from "./project-links.js";
import { PolicyPanel } from "./policy-panel.js";
import { StaleCta } from "./page-ctas.js";
import { PolicyEditor, StalePolicies } from "./project-policies.js";

import { QueueHealthPanel } from "./queue-health.js";
import { Storage } from "./storage.js";
import type { IncidentFilterValues } from "./incident-filters.js";
import { NotificationHistory } from "./notification-history.js";
import { PrimaryNav, type Area } from "./primary-nav.js";
import { IncidentCenter } from "./incident-center.js";
import type { IncidentPage } from "../admin/incident-center.js";
import { Origins } from "./origins.js";
import { Pages, PageConflict } from "./pages.js";
import { ArchiveControl } from "./archive-control.js";
import { ProjectList } from "./project-list.js";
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
import { HttpsFieldError, HttpsPlanConflict } from "./https-plan.js";
import { Installations } from "./installations.js";
import {
  IncidentMissing,
  ProjectActivity,
  ProjectSummary,
} from "./activity.js";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import type {
  Project,
  CreatedProject,
  ListedProject,
} from "../admin/projects.js";
import type { ProjectDetails } from "../admin/details.js";
import type { LocalScope } from "../public/session-links.js";
import "./style.css";

type Report = {
  labInstallation?: string;
  homologationOriginal?: string;
  homologationBinding?: LocalScope;
  recipient: string;
  csrf: string;
  data: null | {
    sources: { source: string; version: string; total: number }[];
    incidents: { id: string; delivery: string }[];
  };
};
const passwordLogin = document.body.dataset.login === "password";
const json = { "Content-Type": "application/json" };

function projectOrder(a: Project, b: Project) {
  return a.name.localeCompare(b.name, "pt-BR") || a.id.localeCompare(b.id);
}
class ProjectChanged extends Error {}
class SessionExpired extends Error {}
const expiredMessage = "Sessão expirada. Entre novamente.";
function Admin() {
  const [session, setSession] = useState({
    generation: 0,
    notice: "",
    refresh: false,
    settings: false,
  });
  return (
    <Panel
      key={session.generation}
      initial={session.generation === 0 || session.refresh}
      refreshing={session.refresh}
      settings={session.settings}
      notice={session.notice}
      reset={(notice, refresh = false, settings = false) =>
        setSession((current) =>
          current.generation === session.generation
            ? { generation: current.generation + 1, notice, refresh, settings }
            : current,
        )
      }
    />
  );
}

function Panel({
  initial,
  refreshing,
  settings,
  notice,
  reset,
}: {
  initial: boolean;
  refreshing: boolean;
  settings: boolean;
  notice: string;
  reset: (message: string, refresh?: boolean, settings?: boolean) => void;
}) {
  const keyField = useRef<HTMLInputElement>(null);
  const controller = useRef(new AbortController());
  const deadline = useRef(Infinity);
  const timer = useRef<number | undefined>(undefined);
  function end(message: string) {
    if (controller.current.signal.aborted) return;
    window.clearTimeout(timer.current);
    controller.current.abort();
    reset(message);
  }
  function checkDeadline() {
    if (Date.now() >= deadline.current) end(expiredMessage);
  }
  function ensureActive() {
    checkDeadline();
    if (controller.current.signal.aborted)
      throw new SessionExpired(expiredMessage);
  }
  useEffect(() => {
    const active = controller.current;
    window.addEventListener("pageshow", checkDeadline);
    window.addEventListener("focus", checkDeadline);
    document.addEventListener("visibilitychange", checkDeadline);
    if (!initial) keyField.current?.focus();
    return () => {
      window.clearTimeout(timer.current);
      active.abort();
      window.removeEventListener("pageshow", checkDeadline);
      window.removeEventListener("focus", checkDeadline);
      document.removeEventListener("visibilitychange", checkDeadline);
    };
  }, []);
  const [report, setReport] = useState<Report | null>(null);
  const [archived, setArchived] = useState(false);
  const [search, setSearch] = useState("");
  const [coverage, setCoverage] = useState("all");
  const [stale, setStale] = useState(false);
  const [projects, setProjects] = useState<ListedProject[]>([]);
  const [pageChange, setPageChange] = useState<{
    id: string;
    archived: boolean;
  } | null>(null);
  const [selected, setSelected] = useState<ProjectDetails | null>(null);
  const [linksRequest, setLinksRequest] = useState(0);
  const [tab, setTab] = useState<ProjectTab>("summary");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(initial);
  const [message, setMessage] = useState(notice);
  const [center, setCenter] = useState<{
    data: IncidentPage;
    filters?: IncidentFilterValues;
    project?: string;
  } | null>(null);
  const [navVersion, setNavVersion] = useState(0);
  const [area, setArea] = useState<Area>(settings ? "settings" : "dashboard");
  const changes = useRef<BroadcastChannel | null>(null);
  const deletion = useRef<"idle" | "sending" | "refresh">("idle");
  const restoring = useRef(settings || (refreshing && !!notice));
  useEffect(() => {
    if (!report && !busy) return;
    function invalidate() {
      if (controller.current.signal.aborted) return;
      checkDeadline();
      if (controller.current.signal.aborted) return;
      // A exclusão em curso precisa comunicar seu resultado antes da remontagem.
      if (deletion.current !== "idle") {
        deletion.current = "refresh";
        return;
      }
      controller.current.abort();
      reset("", true, area === "settings");
    }
    function resume(event: PageTransitionEvent) {
      if (event.persisted) invalidate();
    }
    window.addEventListener("pageshow", resume);
    const channel =
      typeof BroadcastChannel !== "undefined"
        ? new BroadcastChannel("anticlone-admin")
        : null;
    changes.current = channel;
    if (channel)
      channel.onmessage = (event) => {
        if (event.data === "projects-changed") invalidate();
        if (event.data === "policy-inputs-changed")
          invalidateEvaluation((n) => n + 1);
      };
    return () => {
      window.removeEventListener("pageshow", resume);
      channel?.close();
      changes.current = null;
    };
  }, [area, report, !!report || busy]);
  useEffect(() => {
    if (restoring.current && !busy && report) {
      restoring.current = false;
      document
        .getElementById(settings ? "storage-heading" : "page-removal-notice")
        ?.focus();
    }
  }, [report, busy]);
  const focusPages = useRef(false);
  useEffect(() => {
    if (!busy && focusPages.current) {
      focusPages.current = false;
      document.getElementById("section-pages")?.focus();
    }
  }, [busy, selected]);
  const returnId = useRef<string | null>(null);
  useEffect(() => {
    if (!busy && !selected && area === "projects" && returnId.current) {
      (
        document.getElementById("project-" + returnId.current) ??
        document.getElementById("projects-heading")
      )?.focus();
      returnId.current = null;
    }
  }, [busy, area, selected]);
  function navigate(
    next: Area,
    context?: {
      project: string;
      filters: IncidentFilterValues;
      query: URLSearchParams;
    },
  ) {
    if (next === "projects") {
      back();
      return;
    }
    if (next === area && next === "settings") return;
    void run(async () => {
      if (next === "settings" && !(await load()))
        throw new SessionExpired("Sessão expirada. Entre novamente.");
      if (next === "incidents") {
        const [data, fresh] = await Promise.all([
          request(context ? "/incidents?" + context.query : "/incidents"),
          request("/projects"),
        ]);
        setProjects(fresh.sort(projectOrder));
        setStale(false);
        setCenter({
          data,
          filters: context?.filters,
          project: context?.project,
        });
      } else {
        if (next === "dashboard") {
          setProjects((await request("/projects")).sort(projectOrder));
          setStale(false);
        }
        setCenter(null);
      }
      setSelected(null);
      setCreating(false);
      setNavVersion((n) => n + 1);
      setArea(next);
    });
  }
  function openProject(id: string) {
    void run(async () => {
      const data = await request("/projects/" + id);
      setLinksRequest(0);
      setTab("summary");
      setSelected(data);
      setArea("projects");
      setArchived(data.archived);
    });
  }

  const [evaluationVersion, invalidateEvaluation] = useState(0);
  async function request(path: string, options?: RequestInit) {
    ensureActive();
    const res = await fetch(path, {
      ...options,
      signal: controller.current.signal,
    });
    ensureActive();
    if (res.status === 401) {
      if (path === "/session") {
        keyField.current?.focus();
        throw Error(
          passwordLogin ? "Usuário ou senha inválidos." : "Chave recusada",
        );
      }
      end(expiredMessage);
      throw new SessionExpired(expiredMessage);
    }
    if (path === "/lab/policy-evaluation") {
      if (res.status === 404) return null;
      if (!res.ok)
        throw Error(
          "Confira o código de sessão e as condições do laboratório.",
        );
    } else if (options?.method === "POST" && path.startsWith("/projects/")) {
      invalidateEvaluation((n) => n + 1);
      if (res.ok) changes.current?.postMessage("policy-inputs-changed");
    }
    if (path.endsWith("/https-plan") && !res.ok) {
      if (res.status === 400) {
        const error = await res.json().catch(() => null);
        ensureActive();
        if (error?.error === "invalid_https_plan") {
          const field = error.field;
          if (field === "first" || field === "second" || field === "both")
            throw new HttpsFieldError(field);
        }
        throw Error("Confira os endereços HTTPS e a distribuição dos scripts.");
      }
      if (res.status === 409 && options?.method === "POST")
        throw new HttpsPlanConflict("Cadastro alterado em outra sessão.");
      throw Error("Cadastro de homologação indisponível.");
    }
    if (path.endsWith("/ctas/discovery") && res.status >= 500) return null;
    if (path.endsWith("/ctas/discovery") && !res.ok)
      throw Error("Atualize as páginas antes de consultar os links.");
    if (path.endsWith("/ctas") && !res.ok) {
      if (res.status === 409)
        throw new StaleCta(
          "Este link já foi cadastrado ou alterado. Recarregue os CTAs.",
        );
      if (res.status === 400)
        throw Error("Confira o nome e os caminhos do CTA.");
      throw Error("CTAs indisponíveis. Atualize as páginas do projeto.");
    }
    if (path.endsWith("/redirect") && !res.ok) {
      if (res.status === 409)
        throw new StalePolicies(
          "Configuração alterada em outra sessão. Recarregue antes de salvar.",
        );
      throw Error(
        "Não foi possível confirmar a gravação. Recarregue a proteção.",
      );
    }
    if (path.includes("/pages/") && path.endsWith("/delete") && !res.ok) {
      if (res.status === 409)
        throw Error(
          "Exclusão bloqueada. Confira a revisão, o vínculo com o laboratório, os incidentes compartilhados e as tarefas em curso.",
        );
      throw Error("Exclusão não confirmada. Atualize as páginas.");
    }
    if (path.endsWith("/delete") && !res.ok) {
      if (res.status === 404) throw new ProjectChanged();
      if (res.status === 409)
        throw Error(
          "Exclusão bloqueada. Verifique a revisão, o vínculo com o laboratório e as entregas pendentes. Recarregue os projetos.",
        );
      throw Error("Exclusão não confirmada. Recarregue os projetos.");
    }
    if (path.includes("/pages/") && path.endsWith("/edit")) {
      if (res.status === 400)
        throw Error("Confira o nome da página. Use até 80 caracteres.");
      if (res.status === 404) throw Error("Página indisponível para edição.");
      if (res.status === 409)
        throw Error(
          "O nome mudou em outra sessão. Atualize as páginas para comparar as versões.",
        );
    }
    if (
      path.includes("/pages/") &&
      (path.endsWith("/archive") || path.endsWith("/pause")) &&
      [404, 409].includes(res.status)
    )
      throw new PageConflict(
        "A página mudou. Confira os dados antes de confirmar novamente.",
      );
    if (
      path.includes("/pages/") &&
      (path.endsWith("/archive") || path.endsWith("/pause")) &&
      !res.ok
    )
      throw Error(
        "Não foi possível alterar a página. Atualize a lista antes de tentar novamente.",
      );
    if (res.status === 404 && path.includes("/incidents/"))
      throw new IncidentMissing("Incidente indisponível. Atualize a lista.");
    if (path.endsWith("/kit") && !res.ok)
      throw Error(
        "Kit indisponível. Confira o vínculo com o laboratório ativo e tente novamente.",
      );
    if (path.endsWith("/endpoints") && res.status === 409)
      throw Error(
        "Os endpoints mudaram em outra sessão. Seu rascunho foi preservado. Use Recarregar endpoints para consultar a configuração salva.",
      );
    if (path.endsWith("/distribution") && res.status === 409)
      throw Error(
        "A distribuição mudou em outra sessão. Recarregue as versões antes de salvar.",
      );
    if (res.status === 404 && /^\/projects\/[^/]+(?:\/archive)?$/.test(path))
      throw new ProjectChanged("Projeto indisponível. Atualize a lista.");
    if (res.status === 409 && path.endsWith("/archive"))
      throw new ProjectChanged(
        "O projeto mudou. Reabra os detalhes antes de continuar.",
      );
    if (res.status === 409 && path.endsWith("/edit")) throw new EditConflict();
    if (res.status === 409)
      throw Error(
        "A solicitação já foi registrada com outro nome. Atualize o projeto.",
      );
    if (
      path.includes("/authorized-paths") &&
      (res.status === 400 || res.status === 404)
    )
      throw Error(
        "Confira a origem e o caminho. Atualize as autorizações antes de tentar novamente.",
      );
    if (res.status === 400 && path.endsWith("/origins"))
      throw Error(
        "Informe uma origem local diferente da principal, sem caminho ou barra final.",
      );
    if (res.status === 404 && path.includes("/origins"))
      throw Error("Origem ou projeto indisponível. Atualize a lista.");
    if (res.status === 400 && path.endsWith("/pages"))
      throw Error("Confira o caminho da página.");
    if (res.status === 404 && path.endsWith("/pages"))
      throw Error(
        "Cadastro indisponível. Confira se o projeto ou a página está no arquivo e verifique a origem local.",
      );
    if (res.status === 400 && path.endsWith("/installations"))
      throw Error("Confira o nome da instalação e tente novamente.");
    if (
      res.status === 400 &&
      (path.startsWith("/overview?") || path.includes("/incidents?"))
    )
      throw Error(
        "Confira o período em UTC e o domínio. Use apenas o nome do domínio, sem endereço completo ou porta.",
      );
    if (
      res.status === 400 &&
      path.includes("/incidents/") &&
      path.includes("?cursor=")
    )
      throw Error("Página de evidências inválida. Reabra o incidente.");
    if (res.status === 400 && path.startsWith("/notifications"))
      throw Error("Confira os filtros de notificações e aplique novamente.");
    if (res.status === 400)
      throw Error(
        "Confira o nome, a origem local e a descrição de até 500 caracteres.",
      );
    if (res.status === 429)
      throw Error("Limite de tentativas atingido. Aguarde um minuto.");
    if (res.status === 503 && path === "/lab/notifications/test")
      throw Error("O coletor SMTP local não confirmou o recebimento.");
    if (!res.ok) throw Error("Não foi possível concluir a operação.");
    if (res.status !== 204) {
      const data = await res.json();
      ensureActive();
      return data;
    }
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
  async function reloadProjects() {
    const list: ListedProject[] = await request("/projects");
    setProjects(list.sort(projectOrder));
    setStale(false);
  }
  async function refreshArchive(reason: string) {
    try {
      await reloadProjects();
    } catch (error) {
      if (error instanceof SessionExpired) throw error;
      setStale(true);
      throw Error(
        reason + " A lista pode estar desatualizada. Recarregue os projetos.",
      );
    }
    throw Error(reason + " A lista foi atualizada.");
  }
  async function storageRequest(path: string, options?: RequestInit) {
    try {
      return await request(path, options);
    } catch (error) {
      if (error instanceof ProjectChanged) {
        return refreshArchive("O projeto mudou ou ficou indisponível.");
      }
      throw error;
    }
  }
  async function prepareRestore(id: string): Promise<CreatedProject | null> {
    let snapshot: CreatedProject | null = null;
    await run(async () => {
      const project: CreatedProject = await storageRequest("/projects/" + id);
      if (project.id !== id)
        throw Error("Projeto divergente. Recarregue a lista.");
      if (!project.archived) {
        return refreshArchive("O projeto já está ativo.");
      }
      snapshot = project;
    });
    return snapshot;
  }
  function refreshQueued() {
    return deletion.current === "refresh";
  }
  async function removePage(projectId: string, id: string, revision: string) {
    if (deletion.current !== "idle") return false;
    deletion.current = "sending";
    let removed = false;
    await run(async () => {
      await request("/projects/" + projectId + "/pages/" + id + "/delete", {
        method: "POST",
        headers: { ...json, "X-CSRF-Token": report!.csrf },
        body: JSON.stringify({ revision, confirmId: id }),
      });
      removed = true;
      changes.current?.postMessage("projects-changed");
    });
    if ((removed || refreshQueued()) && !controller.current.signal.aborted) {
      controller.current.abort();
      reset(
        removed
          ? "Página excluída definitivamente."
          : "Exclusão não confirmada. O projeto foi atualizado em outra aba.",
        true,
        false,
      );
    }
    deletion.current = "idle";
    return removed;
  }
  async function removeProject(id: string, revision: string) {
    if (deletion.current !== "idle") return false;
    deletion.current = "sending";
    let removed = false;
    await run(async () => {
      await storageRequest("/projects/" + id + "/delete", {
        method: "POST",
        headers: { ...json, "X-CSRF-Token": report!.csrf },
        body: JSON.stringify({ revision, confirmId: id }),
      });
      setProjects((old) => old.filter((p) => p.id !== id));
      setSearch("");
      setPageChange(null);
      returnId.current = null;
      setNavVersion((n) => n + 1);
      removed = true;
      changes.current?.postMessage("projects-changed");
      setMessage("Projeto excluído definitivamente.");
    });
    if (refreshQueued() && !controller.current.signal.aborted) {
      controller.current.abort();
      reset("", true, true);
    }
    deletion.current = "idle";
    return removed;
  }
  async function restoreProject(id: string, revision: string) {
    let restored = false;
    await run(async () => {
      await storageRequest("/projects/" + id + "/archive", {
        method: "POST",
        headers: { ...json, "X-CSRF-Token": report!.csrf },
        body: JSON.stringify({ revision, archived: false }),
      });
      restored = true;
      setProjects((old) =>
        old
          .map((p) => (p.id === id ? { ...p, archived: false } : p))
          .sort(projectOrder),
      );
      setMessage("Projeto restaurado.");
    });
    return restored;
  }
  async function load() {
    ensureActive();
    const started = Date.now();
    const response = await fetch("/report", {
      signal: controller.current.signal,
    });
    ensureActive();
    if (response.status === 401) {
      if (report || refreshing) end(expiredMessage);
      return false;
    }
    if (!response.ok) throw Error("Serviço indisponível");
    const data = await response.json();
    ensureActive();
    if (!Number.isSafeInteger(data.remainingMs) || data.remainingMs <= 0) {
      end(expiredMessage);
      return false;
    }
    deadline.current = Math.min(deadline.current, started + data.remainingMs);
    ensureActive();
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => end(expiredMessage),
      deadline.current - Date.now(),
    );
    try {
      await reloadProjects();
    } catch (error) {
      if (!report) {
        window.clearTimeout(timer.current);
        deadline.current = Infinity;
      }
      throw error;
    }
    ensureActive();
    setReport(data);
    return true;
  }
  useEffect(() => {
    if (!initial) return;
    void run(async () => {
      await load();
    });
  }, []);
  function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const credentials = passwordLogin
      ? { username: form.get("username"), password: form.get("password") }
      : { key: form.get("key") };
    e.currentTarget.reset();
    void run(async () => {
      await request("/session", {
        method: "POST",
        headers: json,
        body: JSON.stringify(credentials),
      });
      window.clearTimeout(timer.current);
      deadline.current = Infinity;
      if (!(await load())) end(expiredMessage);
    });
  }
  function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    try {
      fields.set(
        "originalOrigin",
        report?.homologationOriginal ??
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
      setLinksRequest(0);
      setTab("summary");
      setSelected({ ...saved, installations: [] });
      setCreating(false);
      setMessage("Projeto cadastrado.");
    });
  }
  function reflectEdit(saved: CreatedProject) {
    setSelected((prev) =>
      prev?.id === saved.id ? { ...prev, ...saved } : prev,
    );
  }
  const back = () =>
    void run(async () => {
      try {
        setProjects((await request("/projects")).sort(projectOrder));
        setStale(false);
      } catch (err) {
        if (err instanceof SessionExpired) throw err;
        setStale(true);
        setMessage("Não foi possível atualizar os projetos.");
      }
      setSelected(null);
      setCreating(false);
      setCenter(null);
      setArea("projects");
      returnId.current = selected?.id ?? null;
    });
  const labActive =
    !!selected &&
    !selected.archived &&
    selected.installations.some((i) => i.id === report?.labInstallation);
  return (
    <>
      <header>
        <div>
          <strong>
            <svg
              aria-hidden="true"
              width="29"
              height="32"
              viewBox="0 0 32 36"
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2.5"
              strokeLinejoin="round"
            >
              <path d="M16 2 30 7v10q0 10-14 17Q2 27 2 17V7z" />
              <path d="m9 22 7-13 7 13-7-3z" />
            </svg>
            Anti<span>Clone</span>
          </strong>
          <small>{report?.data ? "LABORATÓRIO" : "PAINEL PRIVADO"}</small>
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
                end("");
              })
            }
          >
            Sair
          </button>
        )}
      </header>
      <main className={report ? "admin-shell" : "login"}>
        {!report ? (
          <form onSubmit={login}>
            <h1>
              {passwordLogin ? "Painel administrativo" : "Acesso privado"}
            </h1>
            {passwordLogin ? (
              <label>
                Usuário
                <input
                  ref={keyField}
                  name="username"
                  autoComplete="username"
                  required
                />
              </label>
            ) : (
              <p>Use a chave temporária do painel.</p>
            )}
            <label>
              {passwordLogin ? "Senha" : "Chave local"}
              <input
                ref={passwordLogin ? undefined : keyField}
                aria-describedby="admin-feedback"
                name={passwordLogin ? "password" : "key"}
                type="password"
                required
                autoComplete={passwordLogin ? "current-password" : "off"}
              />
            </label>
            <button className="primary" disabled={busy}>
              Entrar
            </button>
          </form>
        ) : (
          <>
            <PrimaryNav active={area} busy={busy} onSelect={navigate} />
            <div className="admin-content">
              {refreshing && notice && navVersion === 0 && (
                <p tabIndex={-1} role="status" id="page-removal-notice">
                  {notice}
                </p>
              )}
              {center ? (
                <IncidentCenter
                  key={navVersion}
                  initial={center.data}
                  initialFilters={center.filters}
                  initialProject={center.project}
                  busy={busy}
                  projects={projects}
                  request={request}
                  run={run}
                />
              ) : area === "settings" ? (
                <>
                  <h1>Configurações</h1>
                  {report.data && (
                    <>
                      {" "}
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
                      <QueueHealthPanel
                        busy={busy}
                        request={request}
                        run={run}
                      />
                    </>
                  )}
                  <NotificationHistory
                    key={navVersion}
                    projects={projects}
                    busy={busy}
                    request={request}
                    run={run}
                  />
                  <Storage
                    projects={projects}
                    busy={busy}
                    prepare={prepareRestore}
                    restore={restoreProject}
                    remove={report.data ? removeProject : undefined}
                    reload={() => run(reloadProjects)}
                  />
                  {report.data && (
                    <section aria-label="Diagnóstico da cópia">
                      <h2>Diagnóstico da cópia</h2>
                      <p>Dados sintéticos do laboratório inicial</p>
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
                    </section>
                  )}
                </>
              ) : area === "dashboard" ? (
                <>
                  <div className="row screen-heading">
                    <h1>Dashboard</h1>
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => {
                        setArea("projects");
                        setCreating(true);
                        setMessage("");
                      }}
                    >
                      + Novo projeto
                    </button>
                  </div>
                  <Dashboard
                    key={navVersion}
                    busy={busy}
                    projects={projects.filter((p) => !p.archived)}
                    run={run}
                    request={request}
                    open={openProject}
                  />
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
                      value={report?.homologationOriginal}
                      readOnly={!!report?.homologationOriginal}
                      placeholder="http://127.0.0.1:4330"
                      aria-describedby="hint"
                    />
                  </label>
                  <p id="hint">
                    {report?.homologationOriginal
                      ? "Origem HTTPS configurada para a homologação."
                      : "Use 127.0.0.1 e uma porta de 1 a 65535, exceto 80. O prefixo http:// e a barra final são opcionais."}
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
                  <h1 className="project-title">{selected.name}</h1>
                  <p className="project-origin">{selected.originalOrigin}</p>

                  {selected.archived && (
                    <p className="warning">
                      Projeto arquivado. Histórico disponível para consulta.
                    </p>
                  )}
                  <ProjectTabs active={tab} select={setTab}>
                    {{
                      summary: (
                        <>
                          <ProjectStart
                            project={selected}
                            select={(next) => {
                              setTab(next);
                              document.getElementById("tab-" + next)?.focus();
                            }}
                          />
                          <ProjectSummary
                            key={selected.id + selected.archived}
                            projectId={selected.id}
                            run={run}
                            request={request}
                            busy={busy}
                          />
                          <section aria-label="Administrar">
                            <h2 id="section-registration" tabIndex={-1}>
                              Cadastro do projeto
                            </h2>

                            {selected.description && (
                              <p className="description">
                                {selected.description}
                              </p>
                            )}
                            <small>ID DO PROJETO</small>
                            <code>{selected.id}</code>
                            {!selected.archived && (
                              <ProjectEditor
                                key={"edit-" + selected.id}
                                project={selected}
                                busy={busy}
                                run={run}
                                reload={async () =>
                                  reflectEdit(
                                    await request("/projects/" + selected.id),
                                  )
                                }
                                save={async (body) => {
                                  reflectEdit(
                                    await request(
                                      "/projects/" + selected.id + "/edit",
                                      {
                                        method: "POST",
                                        headers: {
                                          ...json,
                                          "X-CSRF-Token": report.csrf,
                                        },
                                        body,
                                      },
                                    ),
                                  );
                                  setMessage("Projeto atualizado.");
                                }}
                              />
                            )}
                            <ArchiveControl
                              key={selected.id}
                              revision={selected.revision}
                              archived={selected.archived}
                              busy={busy}
                              change={() =>
                                run(async () => {
                                  try {
                                    const updated = await request(
                                      "/projects/" + selected.id + "/archive",
                                      {
                                        method: "POST",
                                        headers: {
                                          ...json,
                                          "X-CSRF-Token": report.csrf,
                                        },
                                        body: JSON.stringify({
                                          revision: selected.revision,
                                          archived: !selected.archived,
                                        }),
                                      },
                                    );
                                    setSelected({ ...selected, ...updated });
                                    setArchived(updated.archived);
                                  } catch (error) {
                                    if (!(error instanceof ProjectChanged))
                                      throw error;
                                    try {
                                      const fresh: ProjectDetails =
                                        await request(
                                          "/projects/" + selected.id,
                                        );
                                      setSelected(fresh);
                                      setArchived(fresh.archived);
                                    } catch (refreshError) {
                                      if (
                                        refreshError instanceof SessionExpired
                                      )
                                        throw refreshError;
                                      setSelected(null);
                                      setStale(true);
                                      throw Error(
                                        "O projeto mudou e não foi possível atualizar os detalhes. Recarregue a lista.",
                                      );
                                    }
                                    throw Error(
                                      "O projeto mudou. Confira os dados atualizados antes de confirmar novamente.",
                                    );
                                  }
                                })
                              }
                            />
                          </section>
                        </>
                      ),
                      protection: (
                        <>
                          <section aria-label="Configurar proteção">
                            <PolicyEditor
                              originalOrigin={selected.originalOrigin}
                              active={tab === "protection"}
                              openLinks={() => {
                                setTab("conversions");
                                setLinksRequest((n) => n + 1);
                                document
                                  .getElementById("tab-conversions")
                                  ?.focus();
                              }}
                              key={
                                "policies-" + selected.id + selected.archived
                              }
                              projectId={selected.id}
                              archived={selected.archived}
                              csrf={report.csrf}
                              busy={busy}
                              request={request}
                              run={run}
                            />
                            <Origins
                              key={"origins-" + selected.id + selected.archived}
                              project={selected}
                              csrf={report.csrf}
                              busy={busy}
                              request={request}
                              run={run}
                            />
                          </section>
                          {labActive && (
                            <section aria-label="Testar">
                              <p className="task-label">Testar</p>

                              <section
                                className="coverage"
                                aria-label="Guia do laboratório"
                              >
                                <h2 id="section-guide" tabIndex={-1}>
                                  Como testar a proteção
                                </h2>
                                <p>
                                  Abra o portal AntiClone Cópia e procure
                                  “Visita de teste”. Use “Testar página” para
                                  abrir o destino da página ou “Testar CTA” para
                                  conferir a oferta escolhida.
                                </p>
                                <p>
                                  Em Proteção, configure o tráfego de cada
                                  redirecionamento. Em “Configurar links de
                                  CTA”, escolha a página e confira o destino de
                                  cada link.
                                </p>
                                <p>
                                  O preview reinicia com dados de exemplo. As
                                  alterações duram até o próximo reinício.
                                </p>
                              </section>

                              <PolicyPanel
                                key={"evaluation-" + selected.id}
                                version={evaluationVersion}
                                projectId={selected.id}
                                csrf={report.csrf}
                                busy={busy}
                                request={request}
                                run={run}
                              />
                            </section>
                          )}
                        </>
                      ),
                      conversions: (
                        <Pages
                          linksRequest={linksRequest}
                          linked={selected.installations.some(
                            (i) => i.id === report.labInstallation,
                          )}
                          remove={
                            report.data
                              ? (id, revision) =>
                                  removePage(selected.id, id, revision)
                              : undefined
                          }
                          refreshProject={async () => {
                            const fresh = await request(
                              "/projects/" + selected.id,
                            );
                            const remount =
                              selected.archived !== fresh.archived;
                            if (remount) focusPages.current = true;
                            setSelected(fresh);
                            setArchived(fresh.archived);
                            return remount;
                          }}
                          onArchive={setPageChange}
                          key={"pages-" + selected.id + selected.archived}
                          project={selected}
                          csrf={report.csrf}
                          busy={busy}
                          request={request}
                          run={run}
                        />
                      ),
                      incidents: (
                        <ProjectActivity
                          openCenter={(filters, query) => {
                            const params = new URLSearchParams(query);
                            params.set("project", selected.id);
                            navigate("incidents", {
                              filters,
                              query: params,
                              project: selected.id,
                            });
                          }}
                          pageChange={pageChange}
                          key={
                            selected.id +
                            selected.archived +
                            selected.alertsPaused
                          }
                          projectId={selected.id}
                          busy={busy}
                          run={run}
                          request={request}
                        />
                      ),
                      installation: (
                        <Installations
                          labInstallation={report.labInstallation}
                          homologationBinding={report.homologationBinding}
                          key={"inst-" + selected.id + selected.archived}
                          project={selected}
                          csrf={report.csrf}
                          busy={busy}
                          request={request}
                          run={run}
                          onVerify={(id, rows) =>
                            setSelected({
                              ...selected,
                              installations: selected.installations.map(
                                (item) =>
                                  item.id !== id
                                    ? item
                                    : {
                                        ...item,
                                        runtimeAt:
                                          rows.find(
                                            (r) => r.source === "runtime",
                                          )?.receivedAt ?? null,
                                        legacyAt:
                                          rows.find(
                                            (r) => r.source === "legacy",
                                          )?.receivedAt ?? null,
                                        runtime:
                                          rows.find(
                                            (r) => r.source === "runtime",
                                          )?.total ?? 0,
                                        legacy:
                                          rows.find(
                                            (r) => r.source === "legacy",
                                          )?.total ?? 0,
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
                      ),
                    }}
                  </ProjectTabs>
                </>
              ) : (
                <>
                  <div className="row">
                    <h1 id="projects-heading" tabIndex={-1}>
                      Meus projetos
                    </h1>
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
                  {stale && (
                    <p role="alert">
                      Lista desatualizada.{" "}
                      <button disabled={busy} onClick={back}>
                        Tentar novamente
                      </button>
                    </p>
                  )}
                  <ProjectList
                    archived={archived}
                    setArchived={setArchived}
                    search={search}
                    setSearch={setSearch}
                    coverage={coverage}
                    setCoverage={setCoverage}
                    busy={busy}
                    projects={projects}
                    open={openProject}
                  />
                </>
              )}
            </div>
          </>
        )}
        <p id="admin-feedback" className="admin-feedback" role="status">
          {message || (busy ? "Carregando…" : "")}
        </p>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Admin />);

function ProjectStart({
  project,
  select,
}: {
  project: ProjectDetails;
  select: (tab: ProjectTab) => void;
}) {
  const total = project.installations.length;
  const connected = project.installations.filter(
    (i) => i.runtimeAt || i.legacyAt,
  ).length;
  const pending = !total || connected < total;
  return (
    <div className="project-start">
      <div>
        <small>INSTALAÇÃO</small>
        <h2>
          {!total
            ? "Nenhuma instalação cadastrada"
            : connected + " de " + total + " com sinal recebido"}
        </h2>
        <p>
          {project.archived
            ? "Consulte os registros anteriores."
            : !total
              ? "Cadastre uma instalação para acompanhar os recebimentos do site."
              : pending
                ? "Confira o código instalado e verifique os recebimentos."
                : "Confira as regras de página e de conversão antes de ativar a proteção."}
        </p>
      </div>
      <button
        className="primary"
        onClick={() =>
          select(
            project.archived
              ? "incidents"
              : pending
                ? "installation"
                : "protection",
          )
        }
      >
        {project.archived
          ? "Consultar incidentes"
          : pending
            ? "Ver instalação"
            : "Configurar proteção"}
      </button>
    </div>
  );
}
