"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Pencil, Play, Plus, RefreshCw, Repeat2, Search, Loader2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useAuth } from "@/contexts/auth-context";
import { canEdit } from "@/lib/permissions";
import { lookupJson } from "@/lib/lookup-client";
import { TaskWorkflowPanel } from "@/components/tasks/task-workflow-panel";
import { TaskLoading } from "@/components/tasks/task-loading";
import { apiJson, buttonClass, primaryClass, fieldClass, ErrorNotice } from "@/components/workflows/controls";
import { localDay } from "@/lib/workflows/schedule";
import { cancelledTaskBlocksRecurrence, recurrenceFrequency, recurrenceState, type RecurringTask } from "@/lib/workflows/recurring-tasks";

const dateTime = (value: string) => new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const columns = "lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.4fr)_minmax(0,1.3fr)_auto]";
const CreateTaskModal = dynamic(() => import("@/components/tasks/create-task-modal").then(module => module.CreateTaskModal), { ssr: false });

export default function RecurringTasksPage() {
  const { user } = useAuth();
  const canCreate = !!user && (canEdit(user, "tarefas") || canEdit(user, "meu-trabalho"));
  const [showCreate, setShowCreate] = useState(false), [creatingOptions, setCreatingOptions] = useState(false);
  const [users, setUsers] = useState<{ id: string; name: string; email?: string | null }[]>([]);
  const [clients, setClients] = useState<{ id: string; name: string }[]>([]);
  const [rules, setRules] = useState<RecurringTask[]>([]);
  const [loading, setLoading] = useState(true), [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [search, setSearch] = useState(""), [status, setStatus] = useState(""), [assignee, setAssignee] = useState("");
  const [editing, setEditing] = useState<string | null>(null), [busy, setBusy] = useState<string | null>(null);
  const request = useRef(0);
  const load = useCallback(async () => {
    const current = ++request.current;
    setRefreshing(true); setError("");
    try {
      const data = await apiJson("/api/tasks/recurring");
      if (!Array.isArray(data)) throw new Error("Não foi possível carregar as recorrências.");
      if (current === request.current) setRules(data);
    } catch (e) { if (current === request.current) setError((e as Error).message); }
    finally { if (current === request.current) { setLoading(false); setRefreshing(false); } }
  }, []);
  useEffect(() => { void load(); return () => { ++request.current; }; }, [load]);
  const today = localDay();
  const people = useMemo(() => [...new Map(rules.flatMap(rule => rule.assignees).map(person => [person.id, person])).values()].sort((a, b) => a.name.localeCompare(b.name)), [rules]);
  const visible = rules.filter(rule => {
    const term = search.trim().toLocaleLowerCase("pt-BR");
    return (!status || recurrenceState(rule, today) === status)
      && (!assignee || (assignee === "unassigned" ? !rule.assignees.length : rule.assignees.some(person => person.id === assignee)))
      && (!term || [rule.title, rule.client?.name, ...rule.assignees.map(person => person.name)].some(text => text?.toLocaleLowerCase("pt-BR").includes(term)));
  });

  async function toggle(rule: RecurringTask) {
    setBusy(rule.id); setError(""); setNotice("");
    try {
      await apiJson(`/api/tasks/${rule.taskId}/workflow`, "PATCH", { enabled: !rule.enabled, expectedUpdatedAt: rule.updatedAt });
      setNotice(rule.enabled ? `Repetição de “${rule.title}” pausada. As tarefas existentes foram preservadas.` : `Repetição de “${rule.title}” retomada.`);
      await load();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(null); }
  }

  async function openCreate() {
    setCreatingOptions(true); setError(""); setNotice("");
    try {
      const [users, clients] = await Promise.all([lookupJson("/api/users"), lookupJson("/api/clients?view=lookup")]);
      setUsers(users); setClients(clients); setShowCreate(true);
    } catch (error) { setError(error instanceof Error ? error.message : "Não foi possível carregar as opções."); }
    finally { setCreatingOptions(false); }
  }

  return <div className="min-w-0 pb-10">
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-xl font-bold text-gray-900">Tarefas recorrentes</h1><p className="mt-1 text-sm text-gray-600">Gerencie as repetições em um só lugar. Horários de Brasília.</p></div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${buttonClass} flex items-center gap-2`} disabled={refreshing || !!busy || !!editing || creatingOptions} onClick={() => { setNotice(""); void load(); }}><RefreshCw size={15} aria-hidden="true" />Atualizar lista</button>
        {canCreate && <button type="button" className={`${primaryClass} flex items-center gap-2`} disabled={creatingOptions || !!busy || !!editing} onClick={() => void openCreate()}>{creatingOptions ? <Loader2 size={15} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}{creatingOptions ? "Carregando opções…" : "Nova tarefa recorrente"}</button>}
      </div>
    </div>
    <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className="text-sm font-medium text-gray-700">Buscar tarefa, cliente ou pessoa<div className="relative mt-1.5"><Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-3 text-gray-500" /><input className={`${fieldClass} pl-9`} value={search} onChange={e => setSearch(e.target.value)} placeholder="Digite para buscar" /></div></label>
      <label className="text-sm font-medium text-gray-700">Situação<select className={`${fieldClass} mt-1.5`} value={status} onChange={e => setStatus(e.target.value)}><option value="">Todas</option>{["Ativa", "Pausada", "Aguarda conclusão", "Encerrada", "Tarefa cancelada"].map(value => <option key={value}>{value}</option>)}</select></label>
      <label className="text-sm font-medium text-gray-700">Responsável<select className={`${fieldClass} mt-1.5`} value={assignee} onChange={e => setAssignee(e.target.value)}><option value="">Todos</option><option value="unassigned">Sem responsável</option>{people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
    </div>
    <ErrorNotice error={error} />
    {error && <button className={`${buttonClass} mb-4`} onClick={() => void load()} disabled={refreshing}>Tentar novamente</button>}
    {notice && <p role="status" className="mb-4 text-sm text-emerald-800">{notice}</p>}
    {loading ? <TaskLoading label="Carregando tarefas recorrentes…" /> : <>
      {refreshing && <TaskLoading compact label="Atualizando recorrências…" />}
      <p className="mb-3 text-sm text-gray-600">{visible.length} de {rules.length} {rules.length === 1 ? "recorrência" : "recorrências"}. Cada série aparece uma vez.</p>
      {!visible.length ? <div className="rounded-xl border border-gray-200 bg-white px-5 py-10 text-center"><Repeat2 size={24} aria-hidden="true" className="mx-auto mb-3 text-gray-500" /><h2 className="text-base font-semibold text-gray-900">{rules.length ? "Nenhuma recorrência com esses filtros" : error ? "A lista ainda não está disponível" : "Nenhuma repetição cadastrada"}</h2><p className="mt-2 text-sm text-gray-600">{rules.length ? "Ajuste a busca ou selecione outra situação." : "Configure uma repetição ao criar uma tarefa ou pelo botão Repetição da linha."}</p></div>
        : <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          <div aria-hidden="true" className={`hidden gap-4 border-b border-gray-200 bg-gray-50 px-4 py-3 text-xs font-semibold text-gray-600 lg:grid ${columns}`}><span>Tarefa / situação</span><span>Responsáveis</span><span>Frequência</span><span>Próxima ocorrência</span><span className="w-40">Ações</span></div>
          <ul className="divide-y divide-gray-200">{visible.map(rule => {
            const state = recurrenceState(rule, today), open = editing === rule.id;
            const nextAt = rule.nextOccurrenceAt === undefined ? rule.nextAt : rule.nextOccurrenceAt;
            const active = state === "Ativa", canResume = !rule.enabled && state !== "Encerrada" && !cancelledTaskBlocksRecurrence(rule.recurrence, rule.taskStatus);
            return <li key={rule.id} className="px-4 py-4">
              <div className={`grid min-w-0 gap-4 sm:grid-cols-2 lg:items-start ${columns}`}>
                <div className="min-w-0"><h2 className="break-words text-sm font-semibold text-gray-900">{rule.title}</h2><p className="mt-1 break-words text-xs text-gray-600">{rule.client?.name || "Sem cliente"}</p><span className={`mt-2 inline-block rounded-md px-2 py-1 text-xs font-medium ${active ? "bg-emerald-100 text-emerald-900" : state === "Pausada" ? "bg-amber-100 text-amber-900" : "bg-gray-100 text-gray-700"}`}>{state}</span>{active && rule.taskStatus === "CANCELLED" && <p className="mt-2 text-xs text-gray-600">Ocorrência anterior cancelada. As próximas continuam programadas.</p>}</div>
                <div className="min-w-0"><p className="mb-1 text-xs font-semibold text-gray-600 lg:sr-only">Responsáveis</p><p className="break-words text-sm text-gray-800">{rule.assignees.map(person => person.name).join(", ") || "Sem responsável"}</p></div>
                <div className="min-w-0"><p className="mb-1 text-xs font-semibold text-gray-600 lg:sr-only">Frequência</p><p className="text-sm text-gray-800">{recurrenceFrequency(rule.recurrence)}</p><p className="mt-1 text-xs text-gray-600">Às {rule.recurrence.time}{rule.recurrence.endDate ? ` · até ${rule.recurrence.endDate.split("-").reverse().join("/")}` : " · sem data final"}</p></div>
                <div><p className="mb-1 text-xs font-semibold text-gray-600 lg:sr-only">Próxima ocorrência</p><p className="text-sm text-gray-800">{active && nextAt ? <time dateTime={nextAt}>{dateTime(nextAt)}</time> : state === "Pausada" ? "Retome para reagendar" : state === "Aguarda conclusão" ? "Após a conclusão" : "Sem próxima repetição"}</p>{active && rule.nextAlreadyCreated && <p className="mt-1 text-xs text-gray-600">Tarefa já criada{rule.nextAt && rule.nextAt !== nextAt ? <><br />Nova tarefa: {dateTime(rule.nextAt)}</> : null}</p>}</div>
                <div className="flex w-40 flex-wrap gap-2">
                  {rule.editable ? <><button className={`${buttonClass} flex items-center gap-1.5`} aria-expanded={open} aria-controls={`editor-${rule.id}`} disabled={!!busy} onClick={() => setEditing(open ? null : rule.id)}><Pencil size={14} aria-hidden="true" />{open ? "Fechar" : "Editar"}</button>{(rule.enabled || canResume) && <button className={`${buttonClass} flex items-center gap-1.5`} disabled={!!busy || !!editing || refreshing} onClick={() => void toggle(rule)} aria-label={`${rule.enabled ? "Pausar" : "Retomar"} repetição de ${rule.title}`}>{busy === rule.id ? <Loader2 size={14} aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : rule.enabled ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}{rule.enabled ? "Pausar" : "Retomar"}</button>}</> : <span className="text-xs text-gray-600">Somente leitura</span>}
                </div>
              </div>
              {open && <div id={`editor-${rule.id}`} className="mt-5"><TaskWorkflowPanel taskId={rule.taskId} initialOpen onSaved={() => { setEditing(null); setNotice(`Repetição de “${rule.title}” atualizada.`); void load(); }} /></div>}
            </li>;
          })}</ul>
        </div>}
      <p className="mt-4 max-w-3xl text-xs leading-relaxed text-gray-600">Pausar interrompe a criação de novas ocorrências e os lembretes da série. Cancelar apenas uma ocorrência semanal ou mensal mantém as próximas programadas. As tarefas já criadas continuam disponíveis. As próximas ocorrências usam os responsáveis da tarefa mais recente, respeitando as automações de etiquetas.</p>
    </>}
    {showCreate && <CreateTaskModal open onClose={() => setShowCreate(false)} onCreated={() => { setNotice("Tarefa recorrente criada. As próximas ocorrências seguirão a frequência escolhida."); void load(); }} users={users} clients={clients} recurringOnly />}
  </div>;
}
