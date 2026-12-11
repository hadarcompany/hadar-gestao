"use client";
import { BrandLoading } from "@/components/brand/loading-screen";

import { lookupJson } from "@/lib/lookup-client";

import { useState, useEffect, useCallback, useRef } from "react";
import { WeeklyPlanner, type CalendarTask } from "@/components/calendar/weekly-planner";
import { useAuth } from "@/contexts/auth-context";
import { canEdit } from "@/lib/permissions";
import { TaskDetailModal } from "@/components/tasks/task-detail-modal";
import { CreateTaskModal } from "@/components/tasks/create-task-modal";
import { getCurrentWeekRange, addDaysToKey } from "@/lib/dates";
import { type TaskData } from "@/lib/types";
import { ChevronLeft, ChevronRight, RotateCcw, Loader2, AlertTriangle } from "lucide-react";

interface DemandComparison {
  deliveryType: string;
  label: string;
  configured: boolean;
  contracted: number;
  programmed: number;
  completed: number;
  missingToProgram: number;
  programmedPendingCompletion: number;
  extra: number;
  unflaggedExcess: number;
}

interface WeekData {
  start: string;
  end: string;
  tasks: CalendarTask[];
  comparison: DemandComparison[] | null;
}

const WEEK_COUNT = 4;

export default function CalendarioPage() {
  const { user } = useAuth();
  const editable = !!user && canEdit(user, "tarefas");
  const [clients, setClients] = useState<{ id: string; name: string; image?: string | null }[]>([]);
  const [users, setUsers] = useState<{ id: string; name: string; image?: string | null }[]>([]);
  const [dateField, setDateField] = useState<"dueDate" | "publishDate">("dueDate");
  const [clientFilter, setClientFilter] = useState("");
  const [anchor, setAnchor] = useState(getCurrentWeekRange().start);
  const [weeks, setWeeks] = useState<WeekData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const version = useRef(0);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedTask, setSelectedTask] = useState<TaskData | null>(null);
  const [createFor, setCreateFor] = useState<{ weekStart: string } | null>(null);

  const fetchWeeks = useCallback(async (background = false) => {
    const request = ++version.current;
    if (!background) setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ anchor, count: String(WEEK_COUNT), dateField });
      if (clientFilter) params.set("clientId", clientFilter);
      const res = await fetch(`/api/calendar?${params}`);
      if (!res.ok) throw Error("Não foi possível carregar o calendário.");
      const data = await res.json();
      if (version.current === request) setWeeks(data.weeks ?? []);
    } catch {
      if (version.current === request) { setWeeks([]); setError("Não foi possível carregar o calendário."); }
    } finally {
      if (version.current === request) setLoading(false);
    }
  }, [anchor, clientFilter, dateField]);

  useEffect(() => {
    lookupJson("/api/clients?view=lookup").then((d) => setClients(d.map((c: { id: string; name: string }) => ({ id: c.id, name: c.name }))));
    lookupJson("/api/users").then(setUsers);
  }, []);

  useEffect(() => { fetchWeeks(); }, [fetchWeeks]);

  useEffect(() => {
    if (!selectedTaskId) { setSelectedTask(null); return; }
    fetch(`/api/tasks/${selectedTaskId}`).then((r) => r.json()).then(setSelectedTask);
  }, [selectedTaskId]);

  async function updatePublishDate(taskId: string, value: string) {
    const response = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [dateField]: value || null }),
    }).catch(() => null);
    if (!response?.ok) { setError("Não foi possível alterar a data. Atualize o calendário e tente novamente."); return false; }
    await fetchWeeks(true);
    return true;
  }

  function goPrev() { setAnchor((a) => addDaysToKey(a, -7 * WEEK_COUNT)); }
  function goNext() { setAnchor((a) => addDaysToKey(a, 7 * WEEK_COUNT)); }
  function goToday() { setAnchor(getCurrentWeekRange().start); }

  const isCurrentWindow = anchor === getCurrentWeekRange().start;

  return (
    <div className="min-h-screen bg-transparent w-full pb-10">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-5">
        <h1 className="text-xl font-bold text-gray-900 tracking-tight">Calendário {dateField === "dueDate" ? "de Entregas" : "de Publicações"}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Tipo de calendário" value={dateField} onChange={e=>setDateField(e.target.value as "dueDate" | "publishDate")} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm"><option value="dueDate">Entrega</option><option value="publishDate">Publicação</option></select>
          <select
            aria-label="Cliente do calendário"
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            className="max-w-full text-xs bg-white border border-gray-200 rounded-lg px-2.5 py-1.5 text-gray-600 focus:outline-none focus:border-accent/50"
          >
            <option value="">Todos os clientes</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <div className="flex items-center bg-white border border-gray-200 rounded-lg">
            <button onClick={goPrev} className="p-1.5 hover:bg-gray-100 rounded-l-lg text-gray-500" title="Semanas anteriores"><ChevronLeft size={15} /></button>
            {!isCurrentWindow && (
              <button onClick={goToday} className="px-2 py-1.5 text-[11px] font-medium text-accent hover:text-accent-dark flex items-center gap-1" title="Semana atual">
                <RotateCcw size={11} /> Hoje
              </button>
            )}
            <button onClick={goNext} className="p-1.5 hover:bg-gray-100 rounded-r-lg text-gray-500" title="Próximas semanas"><ChevronRight size={15} /></button>
          </div>
        </div>
      </div>
      {error && <p role="alert" className="mb-4 text-sm text-red-700">{error} <button type="button" className="underline" onClick={() => void fetchWeeks()}>Atualizar</button></p>}

      {loading ? (
        <BrandLoading label="Carregando calendário…"><div className="flex items-center justify-center py-24"><Loader2 size={28} className="animate-spin text-accent" /></div></BrandLoading>
      ) : (
        <div className="grid min-w-0 gap-3">
          {weeks.map((week, idx) => (
            <WeeklyPlanner key={`${week.start}:${dateField}`} {...week} dateField={dateField} expanded={idx === 0} editable={editable}
              addTask={date => setCreateFor({ weekStart: date })} openTask={setSelectedTaskId} editDate={updatePublishDate}>
              {clientFilter && (
                <div className="border-t border-gray-100 bg-gray-50 px-3 py-2.5">
                  <p className="text-[10px] text-gray-400 uppercase tracking-wide font-semibold mb-1.5">Demanda da semana</p>
                  {week.comparison ? (
                    <div className="space-y-1.5">
                      {week.comparison.filter((c) => c.configured || c.programmed > 0).map((c) => (
                        <div key={c.deliveryType} className="text-[11px]">
                          <div className="flex items-center justify-between text-gray-600">
                            <span className="font-medium">{c.label}</span>
                            <span>{c.completed}/{c.programmed} prog. · {c.contracted} contrat.</span>
                          </div>
                          {c.missingToProgram > 0 && (
                            <p className="text-accent-dark flex items-center gap-1"><AlertTriangle size={10} /> Falta programar {c.missingToProgram}</p>
                          )}
                          {c.programmedPendingCompletion > 0 && (
                            <p className="text-blue-600">Programado(s) a concluir: {c.programmedPendingCompletion}</p>
                          )}
                          {c.extra > 0 && <p className="text-purple-600">Extras: {c.extra}</p>}
                          {c.unflaggedExcess > 0 && (
                            <p className="text-red-600 flex items-center gap-1"><AlertTriangle size={10} /> {c.unflaggedExcess} acima do combinado sem marcação de extra</p>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-gray-400">Demanda semanal não configurada para este cliente.</p>
                  )}
                </div>
              )}
            </WeeklyPlanner>
          ))}
        </div>
      )}

      <CreateTaskModal
        open={!!createFor}
        onClose={() => setCreateFor(null)}
        onCreated={fetchWeeks}
        users={users}
        clients={clients}
        initialClientId={clientFilter || undefined}
        initialPublishDate={dateField === "publishDate" ? createFor?.weekStart : undefined}
        initialDueDate={dateField === "dueDate" ? createFor?.weekStart : undefined}
      />

      <TaskDetailModal
        open={!!selectedTask}
        onClose={() => setSelectedTaskId(null)}
        task={selectedTask}
        onUpdated={() => { fetchWeeks(); setSelectedTaskId(null); }}
        users={users}
        clients={clients}
      />
    </div>
  );
}
