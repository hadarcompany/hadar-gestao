"use client";

import { TaskLoading } from "@/components/tasks/task-loading";

import { InlineField } from "@/components/ui/inline-cell";
import { apiJson } from "@/components/workflows/controls";
import { canEdit } from "@/lib/permissions";
import { lookupJson } from "@/lib/lookup-client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useAuth } from "@/contexts/auth-context";
import { TemplateManager } from "@/components/projects/template-manager";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SelectField } from "@/components/ui/select-field";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ClientIdentity } from "@/components/clients/client-identity";
import { ProjectTaskList } from "@/components/projects/project-task-list";
import { orderProjectTasks } from "@/lib/project-task-order";
import { groupProjectMonths, projectMonth, projectMonthLabel } from "@/lib/project-months";
import { TaskDetailModal } from "@/components/tasks/task-detail-modal";
import { CreateTaskModal } from "@/components/tasks/create-task-modal";
import { PROJECT_STATUSES, PROJECT_COLORS, projectTaskProgress, projectStatusInfo, type ProjectData } from "@/lib/projects";
import { formatDayMonthBR } from "@/lib/dates";
import { type TaskData } from "@/lib/types";
import { Plus, Loader2, ChevronDown, ChevronRight, Pencil, Trash2, FolderKanban, Calendar, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

interface ProjectForm {
  name: string;
  clientId: string;
  dueDate: string;
  status: string;
  color: string;
  description: string;
}

const EMPTY_FORM: ProjectForm = {
  name: "", clientId: "", dueDate: "", status: "EM_ANDAMENTO", color: PROJECT_COLORS[0], description: "",
};

export default function ProjetosPage() {
  const { user } = useAuth();
  const editable = !!user && (canEdit(user, "tarefas") || canEdit(user, "clientes"));
  const [projects, setProjects] = useState<ProjectData[]>([]);
  const [users, setUsers] = useState<{ id: string; name: string; email?: string | null; image?: string | null }[]>([]);
  const [clients, setClients] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [includeOnboarding, setIncludeOnboarding] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [groupByMonth, setGroupByMonth] = useState(true);
  const [collapsedMonths, setCollapsedMonths] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<ProjectData | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ProjectForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ProjectData | null>(null);
  const [deleteTasks, setDeleteTasks] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const deleteLock = useRef(false);
  const [newTaskFor, setNewTaskFor] = useState<ProjectData | null>(null);
  const [newTaskMonth, setNewTaskMonth] = useState("");
  const [duplicate, setDuplicate] = useState<{ project: ProjectData; name: string; month: string; requestId: string; copyRecurrences: boolean } | null>(null);
  const [duplicateSaving, setDuplicateSaving] = useState(false);
  const [duplicateError, setDuplicateError] = useState("");
  const duplicateLock = useRef(false);
  const [selectedTask, setSelectedTask] = useState<TaskData | null>(null);
  const [taskErrors, setTaskErrors] = useState<Record<string, string>>({});
  const [taskLoading, setTaskLoading] = useState<Record<string, boolean>>({});
  const generation = useRef(0), taskRequests = useRef(new Map<string, AbortController>());

  const fetchProjects = useCallback(async () => {
    const version = ++generation.current;
    taskRequests.current.forEach(controller => controller.abort()); taskRequests.current.clear();
    setTaskErrors({}); setTaskLoading({});
    setLoading(true);
    try {
      const res = await fetch(includeOnboarding ? "/api/projects?view=board" : "/api/projects?kind=GERAL&view=board");
      if (!res.ok) throw new Error("Não foi possível carregar os projetos.");
      const data = await res.json();
      if (!Array.isArray(data)) throw new Error("Resposta de projetos inválida. Tente novamente.");
      if (version === generation.current) { setProjects(data); setError(null); }
    } catch (failure) {
      if (version === generation.current) setError((failure as Error).message);
    } finally {
      if (version === generation.current) setLoading(false);
    }
  }, [includeOnboarding]);

  useEffect(() => { fetchProjects(); }, [fetchProjects]);
  useEffect(() => () => { ++generation.current; taskRequests.current.forEach(controller => controller.abort()); }, []);

  async function loadTasks(id: string) {
    if (taskRequests.current.has(id)) return;
    const controller = new AbortController(), version = generation.current;
    taskRequests.current.set(id, controller); setTaskLoading(previous => ({ ...previous, [id]: true }));
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(id)}`, { signal: controller.signal, cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível carregar as tarefas.");
      if (!Array.isArray(data.tasks) || !Number.isSafeInteger(data.taskOrderVersion)) throw new Error("Não foi possível carregar as tarefas. Tente novamente.");
      if (controller.signal.aborted || version !== generation.current) return;
      setProjects(previous => previous.map(project => project.id === id ? { ...project, tasks: data.tasks, taskOrderVersion: data.taskOrderVersion, tasksLoaded: true } : project));
    } catch (failure) {
      if (!controller.signal.aborted && version === generation.current) setTaskErrors(previous => ({ ...previous, [id]: (failure as Error).message }));
    } finally {
      if (taskRequests.current.get(id) === controller) { taskRequests.current.delete(id); setTaskLoading(previous => ({ ...previous, [id]: false })); }
    }
  }
  useEffect(() => {
    if (loading) return;
    projects.forEach(project => { if (expanded[project.id] && project.tasksLoaded === false && !taskLoading[project.id] && !taskErrors[project.id]) void loadTasks(project.id); });
  }, [projects, expanded, loading, taskLoading, taskErrors]);

  useEffect(() => {
    lookupJson("/api/users").then(setUsers);
    lookupJson("/api/clients?view=lookup").then((d) => setClients(d.map((c: { id: string; name: string }) => ({ id: c.id, name: c.name }))));
  }, []);

  // Em aberto primeiro, depois pelo prazo mais próximo.
  const sorted = useMemo(() => [...projects].sort((a, b) => {
    const aDone = a.status === "CONCLUIDO" ? 1 : 0;
    const bDone = b.status === "CONCLUIDO" ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    if (!a.dueDate && !b.dueDate) return a.name.localeCompare(b.name);
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate.localeCompare(b.dueDate);
  }), [projects]);

  const openCount = projects.filter((p) => p.status !== "CONCLUIDO").length;
  const projectGroups = useMemo(() => groupByMonth ? groupProjectMonths(sorted, project => project.dueDate) : [["", sorted] as const], [sorted, groupByMonth]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setError(null);
    setShowForm(true);
  }

  function openNewTask(project: ProjectData, month = "") {
    setNewTaskMonth(month);
    setNewTaskFor(project);
  }

  function openDuplicate(project: ProjectData) {
    setDuplicate({ project, name: `${project.name.slice(0, 192)} (cópia)`, month: projectMonth(project.dueDate), requestId: crypto.randomUUID(), copyRecurrences: true });
    setDuplicateError("");
  }

  async function duplicateProject(event: React.FormEvent) {
    event.preventDefault();
    if (!duplicate || duplicateLock.current) return;
    duplicateLock.current = true;
    setDuplicateSaving(true);
    setDuplicateError("");
    try {
      const saved: ProjectData = await apiJson(`/api/projects/${encodeURIComponent(duplicate.project.id)}/duplicate`, "POST", {
        name: duplicate.name, month: duplicate.month, requestId: duplicate.requestId, copyRecurrences: duplicate.copyRecurrences,
      });
      setProjects(previous => [saved, ...previous.filter(project => project.id !== saved.id)]);
      setCollapsedMonths(previous => ({ ...previous, [projectMonth(saved.dueDate)]: false }));
      setExpanded(previous => ({ ...previous, [saved.id]: true }));
      setDuplicate(null);
    } catch (failure) {
      setDuplicateError((failure as Error).message);
    } finally {
      duplicateLock.current = false;
      setDuplicateSaving(false);
    }
  }

  function openEdit(p: ProjectData) {
    setEditing(p);
    setForm({
      name: p.name,
      clientId: p.clientId ?? "",
      dueDate: p.dueDate ? p.dueDate.slice(0, 10) : "",
      status: p.status,
      color: p.color ?? PROJECT_COLORS[0],
      description: p.description ?? "",
    });
    setError(null);
    setShowForm(true);
  }

  async function save() {
    if (!form.name.trim()) { setError("Dê um nome ao projeto."); return; }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(editing ? `/api/projects/${editing.id}` : "/api/projects", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, clientId: form.clientId || null, dueDate: form.dueDate || null }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Não foi possível salvar o projeto");
      const saved: ProjectData = await res.json();
      setProjects((prev) => (editing ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev]));
      if (!editing) setExpanded((e) => ({ ...e, [saved.id]: true }));
      setCollapsedMonths(previous => ({ ...previous, [projectMonth(saved.dueDate)]: false }));
      setShowForm(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function quickEdit(project: ProjectData, changes: Record<string, unknown>) {
    const updated = await apiJson(`/api/projects/${project.id}`, "PATCH", changes);
    setProjects(previous => previous.map(item => item.id === project.id ? updated : item));
  }

  async function changeStatus(p: ProjectData, status: string) {
    setProjects((prev) => prev.map((x) => (x.id === p.id ? { ...x, status } : x)));
    const res = await fetch(`/api/projects/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    }).catch(() => null);
    if (!res?.ok) fetchProjects();
  }

  async function remove(p: ProjectData) {
    if (deleteLock.current) return;
    deleteLock.current = true;
    setDeleting(true); setDeleteError("");
    try {
      await apiJson(`/api/projects/${encodeURIComponent(p.id)}${deleteTasks ? "?deleteTasks=1" : ""}`, "DELETE");
      setProjects(previous => previous.filter(project => project.id !== p.id));
      setConfirmDelete(null);
      setShowForm(false);
    } catch (failure) {
      setDeleteError((failure as Error).message);
    } finally {
      setDeleting(false);
      deleteLock.current = false;
    }
  }

  function updateTask(updated: TaskData) {
    setSelectedTask((current) => current?.id === updated.id ? updated : current);
    setProjects((prev) => prev.map((p) => ({ ...p, tasks: p.tasks.map((t) => (t.id === updated.id ? updated : t)) })));
  }

  function addClone(clone: TaskData) {
    setProjects((prev) => prev.map((p) => (p.id === clone.projectId ? { ...p, tasks: [...p.tasks, clone] } : p)));
  }

  function updateOrder(projectId: string, taskIds: string[], taskOrderVersion: number) {
    setProjects(previous => previous.map(project => project.id === projectId ? { ...project, tasks: orderProjectTasks(project.tasks, { taskIds }), taskOrderVersion } : project));
  }

  return (
    <div className="min-h-screen bg-transparent w-full pb-10">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between mb-5 gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 tracking-tight">Projetos</h1>
          <p className="text-xs text-gray-400 mt-0.5">{openCount} em aberto · {projects.length} no total</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <TemplateManager projects={projects} clients={clients} onCreated={fetchProjects} />
          <button type="button" aria-pressed={groupByMonth} onClick={() => setGroupByMonth(current => !current)} className={cn("flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium", groupByMonth ? "border-accent/30 bg-accent/10 text-accent-dark" : "border-gray-200 bg-white text-gray-600")}><Calendar size={14} /> {groupByMonth ? "Projetos por mês" : "Todos os projetos"}</button>
          <label className="flex items-center gap-1.5 text-xs text-gray-500 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeOnboarding}
              onChange={(e) => setIncludeOnboarding(e.target.checked)}
              className="rounded accent-current text-accent"
            />
            Mostrar onboardings
          </label>
          <button
            onClick={openCreate}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-accent hover:bg-accent-dark text-white rounded-lg transition-colors"
          >
            <Plus size={15} /> Novo projeto
          </button>
        </div>
      </div>

      {error && !showForm && <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><p>{error}</p><button type="button" className="rounded underline focus-visible:ring-2 focus-visible:ring-accent" onClick={() => void fetchProjects()}>Tentar novamente</button></div>}
      {loading ? (
        <TaskLoading />
      ) : sorted.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center bg-white border border-gray-200 border-dashed rounded-xl">
          <FolderKanban size={28} className="text-gray-300 mb-3" />
          <h3 className="text-sm font-medium text-gray-900 mb-1">Nenhum projeto ainda</h3>
          <p className="text-xs text-gray-400 mb-4">Agrupe tarefas em projetos para acompanhar prazo e progresso.</p>
          <button onClick={openCreate} className="px-4 py-2 text-xs font-semibold bg-accent hover:bg-accent-dark text-white rounded-lg transition-colors">
            Criar primeiro projeto
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {projectGroups.map(([month, monthProjects]) => <section key={month || "undated"} className="space-y-3">
            {groupByMonth && <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2.5">
              <button type="button" aria-expanded={!collapsedMonths[month]} aria-label={`Projetos de ${projectMonthLabel(month)}`} onClick={() => setCollapsedMonths(current => ({ ...current, [month]: !current[month] }))} className="flex items-center gap-2 text-sm font-semibold text-accent-dark">
                {collapsedMonths[month] ? <ChevronRight size={16} /> : <ChevronDown size={16} />}{month ? projectMonthLabel(month) : "Sem prazo"}<span className="text-xs font-normal text-gray-500">{monthProjects.length} {monthProjects.length === 1 ? "projeto" : "projetos"}</span>
              </button>
              {editable && <button type="button" onClick={() => { openCreate(); setForm(previous => ({ ...previous, dueDate: month ? `${month}-01` : "" })); }} className="flex items-center gap-1 text-xs font-medium text-accent hover:underline"><Plus size={14} /> Novo projeto</button>}
            </div>}
          {(!groupByMonth || !collapsedMonths[month]) && monthProjects.map((p) => {
            const open = !!expanded[p.id];
            const { done, total, pct } = projectTaskProgress(p);
            const color = p.color ?? PROJECT_COLORS[0];
            const status = projectStatusInfo(p.status);
            return (
              <div key={p.id} className="bg-white border border-gray-200 rounded-xl overflow-hidden" style={{ borderLeft: `4px solid ${color}` }}>
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 px-3 py-2.5">
                  <div className="flex basis-full sm:basis-0 flex-1 items-center gap-2 min-w-0">
                    <button type="button" onClick={() => setExpanded(current => ({ ...current, [p.id]: !open }))} aria-expanded={open} aria-label={`${open ? "Recolher" : "Expandir"} projeto ${p.name}`} className="shrink-0 rounded p-1 hover:bg-gray-100">
                      {open ? <ChevronDown size={16} style={{ color }} /> : <ChevronRight size={16} style={{ color }} />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="break-words text-sm font-semibold" style={{ color }}><InlineField label={`Nome do projeto — ${p.name}`} value={p.name} display={p.name} editable={editable} required maxLength={200} onSave={name => quickEdit(p, { name })} /></div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-500"><span>{total} {total === 1 ? "tarefa" : "tarefas"}</span><InlineField label={`Cliente do projeto — ${p.name}`} type="select" value={p.clientId || ""} display={p.client?.name || "Sem cliente"} editable={editable} options={[{value:"",label:"Sem cliente"},...clients.map(c => ({value:c.id,label:c.name}))]} onSave={clientId => quickEdit(p, { clientId: clientId || null })} /></div>
                    </div>
                  </div>

                  <div className="hidden md:flex items-center gap-2 w-40 shrink-0" title={`${pct}% concluído`}>
                    <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: color }} />
                    </div>
                    <span className="text-[11px] text-gray-500 w-10 text-right">{done}/{total}</span>
                  </div>

                  <div className="block shrink-0 text-[11px] text-gray-500"><InlineField label={`Prazo do projeto — ${p.name}`} type="date" value={p.dueDate?.slice(0,10) || ""} display={<span className="inline-flex items-center gap-1"><Calendar size={11} />{p.dueDate ? formatDayMonthBR(p.dueDate) : "Sem prazo"}</span>} editable={editable} onSave={dueDate => quickEdit(p, { dueDate: dueDate || null })} /></div>

                  <select
                    value={p.status}
                    onChange={(e) => changeStatus(p, e.target.value)}
                    aria-label="Status do projeto"
                    className={cn("text-[11px] font-medium rounded-full px-2 py-0.5 border-0 focus:outline-none cursor-pointer shrink-0", status.color)}
                  >
                    {PROJECT_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>

                  <button onClick={() => openNewTask(p)} title="Adicionar tarefa" className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-accent-dark transition-colors shrink-0">
                    <Plus size={15} />
                  </button>
                  {!!user && canEdit(user, "tarefas") && <button type="button" onClick={() => openDuplicate(p)} title="Duplicar projeto" aria-label={`Duplicar projeto ${p.name}`} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-accent-dark transition-colors shrink-0"><Copy size={15} /></button>}
                  <button onClick={() => openEdit(p)} title="Editar projeto" className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-accent-dark transition-colors shrink-0">
                    <Pencil size={14} />
                  </button>
                </div>

                {open && (
                  <div className="border-t border-gray-100">
                    {p.tasksLoaded === false ? <div className="flex items-center gap-2 px-4 py-4 text-sm text-gray-600">
                      {taskErrors[p.id] ? <><p role="alert">{taskErrors[p.id]}</p><button type="button" className="rounded underline focus-visible:ring-2 focus-visible:ring-accent" onClick={() => { setTaskErrors(previous => ({ ...previous, [p.id]: "" })); void loadTasks(p.id); }}>Tentar novamente</button></> : <TaskLoading compact />}
                    </div> : p.tasks.length === 0 ? (
                      <div className="flex items-center justify-between px-4 py-4 text-xs text-gray-400">
                        Nenhuma tarefa neste projeto ainda.
                        <button onClick={() => openNewTask(p)} className="font-medium text-accent hover:text-accent-dark">Adicionar tarefa</button>
                      </div>
                    ) : (
                      <ProjectTaskList projectId={p.id} tasks={p.tasks} version={p.taskOrderVersion} users={users} showClient={!p.client} monthly onAddTask={month => openNewTask(p, month)}
                        onUpdated={updateTask} onCloned={addClone} onOpenDetail={setSelectedTask} onReload={fetchProjects}
                        onReordered={(ids, version) => updateOrder(p.id, ids, version)} />
                    )}
                  </div>
                )}
              </div>
            );
          })}
          </section>)}
        </div>
      )}

      <Modal open={showForm} onClose={() => setShowForm(false)} title={editing ? "Editar projeto" : "Novo projeto"} size="md">
        <div className="space-y-3">
          <Input label="Nome *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ex: Lançamento do site" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <SelectField
              label="Cliente"
              value={form.clientId}
              onChange={(v) => setForm({ ...form, clientId: v })}
              placeholder="Sem cliente"
              options={clients.map((c) => ({ value: c.id, label: c.name }))}
            />
            <Input label="Prazo" type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            <SelectField
              label="Status"
              value={form.status}
              onChange={(v) => setForm({ ...form, status: v })}
              options={PROJECT_STATUSES.map((s) => ({ value: s.value, label: s.label }))}
            />
            <div className="space-y-1.5">
              <span className="block text-xs text-gray-500 uppercase tracking-wider font-medium">Cor</span>
              <div className="flex flex-wrap gap-2 pt-1">
                {PROJECT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setForm({ ...form, color: c })}
                    aria-label={`Cor ${c}`}
                    aria-pressed={form.color === c}
                    className={cn("w-6 h-6 rounded-full transition-transform", form.color === c && "ring-2 ring-offset-2 ring-gray-400 scale-110")}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>
          <Textarea label="Descrição" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} />

          {error && <p className="text-xs text-red-600">{error}</p>}

          <div className="flex items-center justify-between gap-2 pt-1">
            {editing && user?.role === "ADMIN" ? (
              <button
                onClick={() => { setDeleteTasks(false); setDeleteError(""); setConfirmDelete(editing); }}
                className="flex items-center gap-1.5 px-3 py-2 text-xs text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              >
                <Trash2 size={13} /> Excluir
              </button>
            ) : <span />}
            <div className="flex gap-2">
              <button onClick={() => setShowForm(false)} className="px-4 py-2 text-xs font-medium text-gray-500 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors">
                Cancelar
              </button>
              <button
                onClick={save}
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold text-white bg-accent hover:bg-accent-dark rounded-lg transition-colors disabled:opacity-50"
              >
                {saving ? <Loader2 size={13} className="inline animate-spin" /> : editing ? "Salvar" : "Criar projeto"}
              </button>
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!confirmDelete}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => confirmDelete && remove(confirmDelete)}
        title="Excluir projeto"
        message={deleteTasks ? `Excluir "${confirmDelete?.name}" e todas as tarefas vinculadas?` : `Excluir "${confirmDelete?.name}" e manter as tarefas individuais?`}
        confirmLabel={deleting ? "Excluindo…" : deleteTasks ? "Excluir tudo" : "Excluir projeto"}
        busy={deleting}
      >
        <label className="mt-4 flex items-start gap-2 rounded-lg border border-gray-200 p-3 text-left text-sm text-gray-800">
          <input type="checkbox" checked={deleteTasks} disabled={deleting} onChange={event => setDeleteTasks(event.target.checked)} className="mt-0.5 accent-accent" />
          <span>Excluir também as tarefas deste projeto<span className="mt-1 block text-xs text-gray-600">Inclui checklists, comentários e anexos vinculados às tarefas.</span></span>
        </label>
        {deleteError && <p role="alert" className="mt-3 text-xs text-red-700">{deleteError}</p>}
      </ConfirmDialog>
      <Modal open={!!duplicate} onClose={() => { if (!duplicateLock.current) setDuplicate(null); }} title="Duplicar projeto" size="md">
        {duplicate && <form onSubmit={duplicateProject} className="space-y-4">
          <p className="text-sm text-gray-700">Projeto de origem: <strong>{duplicate.project.name}</strong></p>
          <label className="block space-y-1 text-sm font-medium text-gray-700">Nome da cópia
            <Input value={duplicate.name} maxLength={200} required disabled={duplicateSaving} onChange={event => setDuplicate(previous => previous && ({ ...previous, name: event.target.value }))} />
          </label>
          <label className="flex items-center gap-2 text-sm text-gray-800">
            <input type="checkbox" checked={duplicate.copyRecurrences} disabled={duplicateSaving} onChange={event => setDuplicate(previous => previous && ({ ...previous, copyRecurrences: event.target.checked }))} className="accent-accent" />
            Copiar recorrências para as novas tarefas
          </label>
          <label className="block space-y-1 text-sm font-medium text-gray-700">Mês de destino (opcional)
            <Input type="month" value={duplicate.month} min="1900-01" max="9998-12" disabled={duplicateSaving} onChange={event => setDuplicate(previous => previous && ({ ...previous, month: event.target.value }))} />
          </label>
          <p className="text-xs leading-relaxed text-gray-600">Escolha outro mês para deslocar os prazos e as datas de publicação. A cópia inclui as tarefas, os responsáveis, as etiquetas e a ordem. As tarefas começam em A Fazer, com os checklists desmarcados.{!duplicate.project.dueDate && " Se escolher um mês, o prazo do novo projeto será o último dia desse mês."}</p>
          {duplicateError && <p role="alert" className="text-sm text-red-700">{duplicateError}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" disabled={duplicateSaving} onClick={() => setDuplicate(null)} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-700 disabled:opacity-50">Cancelar</button>
            <button type="submit" disabled={duplicateSaving || !duplicate.name.trim()} className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{duplicateSaving ? <Loader2 className="animate-spin" size={15} /> : <Copy size={15} />}{duplicateSaving ? "Duplicando…" : "Duplicar projeto"}</button>
          </div>
        </form>}
      </Modal>

      <CreateTaskModal
        open={!!newTaskFor}
        onClose={() => setNewTaskFor(null)}
        onCreated={fetchProjects}
        users={users}
        clients={clients}
        initialClientId={newTaskFor?.clientId ?? undefined}
        initialProjectId={newTaskFor?.id}
        initialDueDate={newTaskMonth ? `${newTaskMonth}-01` : undefined}
      />

      <TaskDetailModal
        open={!!selectedTask}
        onClose={() => setSelectedTask(null)}
        task={selectedTask}
        onAttachmentsChanged={fetchProjects}
        onUpdated={() => { fetchProjects(); setSelectedTask(null); }}
        onTaskChanged={updateTask}
        users={users}
        clients={clients}
      />
    </div>
  );
}
