"use client";

import { ChevronDown, Plus } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { ClientIdentity } from "@/components/clients/client-identity";
import { addDaysToKey, formatDateKeyBR, getTodayKey } from "@/lib/dates";
import { statusColor, statusLabel } from "@/lib/status-labels";
import { taskTypeLabel } from "@/lib/task-category";

export type CalendarDateField = "dueDate" | "publishDate";
export interface CalendarTask {
  id: string;
  title: string;
  type: string | null;
  status: string;
  publishDate: string | null;
  dueDate: string | null;
  isExtra: boolean;
  client: { id: string; name: string; logoUrl?: string | null } | null;
  assignees?: { user: { id: string; name: string; image?: string | null } }[];
}

type PersonLane = { id: string; name: string; image?: string | null; days: Map<string, CalendarTask[]> };
const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" });

export function WeeklyPlanner({ start, end, tasks, dateField, expanded, editable, addTask, openTask, editDate, children }: {
  start: string; end: string; tasks: CalendarTask[]; dateField: CalendarDateField; expanded: boolean;
  editable: boolean; addTask: (date: string) => void; openTask: (taskId: string) => void;
  editDate: (taskId: string, date: string) => Promise<boolean>; children?: React.ReactNode;
}) {
  const dates = Array.from({ length: 7 }, (_, index) => addDaysToKey(start, index));
  const byPerson = new Map<string, PersonLane>();
  const totals = new Map<string, number>();
  for (const task of tasks) {
    const day = task[dateField]?.slice(0, 10);
    if (!day || !dates.includes(day)) continue;
    totals.set(day, (totals.get(day) || 0) + 1);
    const people = task.assignees?.length ? task.assignees.map(assignee => assignee.user) : [{ id: "", name: "Sem responsável", image: null }];
    for (const person of people) {
      const lane = byPerson.get(person.id) ?? { ...person, days: new Map<string, CalendarTask[]>() };
      const items = lane.days.get(day) ?? [];
      lane.days.set(day, [...items, task]);
      byPerson.set(person.id, lane);
    }
  }
  const lanes = [...byPerson.values()].sort((a, b) => Number(!a.id) - Number(!b.id) || a.name.localeCompare(b.name, "pt-BR"));
  const today = getTodayKey();
  return <details className="navy-expandable overflow-hidden" open={expanded}>
    <summary><span><strong>{formatDateKeyBR(start)} a {formatDateKeyBR(end)}</strong><small>{tasks.length} {tasks.length === 1 ? "tarefa" : "tarefas"}</small></span><ChevronDown size={18} aria-hidden="true" /></summary>
    {editable && <button onClick={() => addTask(start)} className="m-3 inline-flex items-center gap-2 rounded border border-gray-200 px-3 py-2 text-sm md:hidden"><Plus size={14} />Nova tarefa nesta semana</button>}
    <div className="calendar-planner-scroller" tabIndex={0} role="region" aria-label={`Quadro semanal de ${formatDateKeyBR(start)}`}>
      <div className="calendar-planner">
        <div className="calendar-planner-head">
          <div className="calendar-planner-person">Responsável</div>
          {dates.map(day => <div key={day} className="calendar-planner-date" data-today={day === today}>
            <div><p className="font-medium capitalize">{weekday.format(new Date(day + "T00:00:00Z"))}</p><time dateTime={day}>{formatDateKeyBR(day).slice(0, 5)} · {totals.get(day) || 0}</time></div>
            {editable && <button onClick={() => addTask(day)} className="rounded p-1.5 hover:bg-gray-100" aria-label={`Adicionar tarefa em ${formatDateKeyBR(day)}`}><Plus size={15} /></button>}
          </div>)}
        </div>
        {!lanes.length && <p className="p-5 text-sm text-gray-600">Nenhuma tarefa nesta semana.</p>}
        {lanes.map(lane => <div key={lane.id || "unassigned"} className="calendar-planner-lane">
          <div className="calendar-planner-person"><Avatar name={lane.name} image={lane.image} size={27} /><strong className="min-w-0 break-words text-sm font-medium">{lane.name}</strong></div>
          {dates.map(day => {
            const items = lane.days.get(day);
            return <div className={`calendar-planner-cell ${items?.length ? "" : "calendar-planner-cell-empty"}`} key={day} data-today={day === today}>
              {!!items?.length && <p className="mb-1 text-xs capitalize text-gray-600 md:hidden">{weekday.format(new Date(day + "T00:00:00Z"))} · {formatDateKeyBR(day).slice(0, 5)}</p>}
              {items?.map(task => <article key={task.id} className="min-w-0 space-y-2 rounded-lg border border-gray-200 bg-white p-2.5">
                {task.client && <div className="min-w-0 overflow-hidden text-xs"><ClientIdentity client={task.client} size={16} /></div>}
                <button onClick={() => openTask(task.id)} className="block w-full break-words text-left text-sm font-medium text-gray-900 hover:text-accent-dark">{task.title}</button>
                <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${statusColor(task.status)}`}>{statusLabel(task.status)}</span>
                {(taskTypeLabel(task) || task.isExtra) && <p className="text-xs text-gray-600">{[taskTypeLabel(task), task.isExtra ? "Extra" : null].filter(Boolean).join(" · ")}</p>}
                {editable && <div className="space-y-1">
                  <input key={day} type="date" className="w-full rounded border border-gray-200 bg-white px-1 py-1 text-xs text-gray-600" aria-label={`Alterar a data de ${task.title}`} defaultValue={day}
                    onBlur={async event => {
                      const input = event.currentTarget, attempted = input.value;
                      if (!attempted) { input.value = day; return; }
                      if (attempted !== day && !await editDate(task.id, attempted) && input.value === attempted) input.value = day;
                    }} />
                  <button type="button" onClick={() => void editDate(task.id, "")} className="text-xs text-gray-600 hover:underline" aria-label={`Remover a data de ${task.title}`}>Remover data</button>
                </div>}
              </article>)}
            </div>;
          })}
        </div>)}
      </div>
    </div>
    {children}
  </details>;
}
