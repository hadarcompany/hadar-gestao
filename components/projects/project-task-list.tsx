"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { GripVertical, ArrowUp, ArrowDown, ChevronDown, ChevronRight, Plus } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { canEdit } from "@/lib/permissions";
import { moveProjectTask, orderProjectTasks } from "@/lib/project-task-order";
import { groupProjectMonths, projectMonth, projectMonthLabel } from "@/lib/project-months";
import { DEFAULT_TASK_COLUMNS, type TaskColumnKey } from "@/lib/task-columns";
import type { TaskData, UserSummary } from "@/lib/types";
import { TaskRow } from "@/components/tasks/task-row";
import { TaskListHeader } from "@/components/tasks/task-list-header";
import { Floating } from "@/components/ui/floating";

interface Gesture {
  pointerId: number; id: string; startX: number; startY: number; x: number; y: number;
  active: boolean; target: string | null; after: boolean; initialIds: string;
  handle: HTMLButtonElement;
}

export function ProjectTaskList({ projectId, tasks, version = 0, users, showClient = true, monthly = false, onAddTask, onUpdated, onCloned, onOpenDetail, onReordered, onReload }: {
  projectId: string; tasks: TaskData[]; version?: number; users: UserSummary[]; showClient?: boolean;
  monthly?: boolean; onAddTask?: (month: string) => void;
  onUpdated: (task: TaskData) => void; onCloned?: (task: TaskData) => void; onOpenDetail: (task: TaskData) => void;
  onReordered: (ids: string[], version: number) => void; onReload: () => void;
}) {
  const { user } = useAuth();
  const editable = !!user && canEdit(user, "tarefas");
  const [columns, setColumns] = useState<TaskColumnKey[]>(DEFAULT_TASK_COLUMNS);
  const [byMonth, setByMonth] = useState(monthly);
  const [collapsedMonths, setCollapsedMonths] = useState<Record<string, boolean>>({});
  const [optimistic, setOptimistic] = useState<string[] | null>(null), [saving, setSaving] = useState(false);
  const [error, setError] = useState(""), [message, setMessage] = useState("");
  const [drag, setDrag] = useState<{ id: string; target: string | null; after: boolean } | null>(null);
  const container = useRef<HTMLDivElement>(null), ghost = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null), lock = useRef(false), ignoreClick = useRef(false);
  const focusAfterSave = useRef<string | null>(null);
  const rendered = optimistic ? orderProjectTasks(tasks, { taskIds: optimistic }) : tasks;
  const groups = byMonth ? groupProjectMonths(rendered, task => task.dueDate) : [["", rendered] as const];

  function sameMonth(first: string, second: string) {
    if (!byMonth) return true;
    const source = tasks.find(task => task.id === first);
    const target = tasks.find(task => task.id === second);
    return !!source && !!target && projectMonth(source.dueDate) === projectMonth(target.dueDate);
  }
  useLayoutEffect(() => {
    if (saving || !focusAfterSave.current) return;
    const id = focusAfterSave.current; focusAfterSave.current = null;
    [...(container.current?.querySelectorAll<HTMLButtonElement>("[data-order-handle]") || [])].find(button => button.dataset.orderHandle === id)?.focus({ preventScroll: true });
  }, [saving, tasks]);

  function release(current: Gesture | null) {
    if (!current) return;
    try { if (current.handle.hasPointerCapture(current.pointerId)) current.handle.releasePointerCapture(current.pointerId); } catch { /* the row may have unmounted */ }
  }
  function cancel() { const current = gesture.current; gesture.current = null; setDrag(null); release(current); }
  function locate() {
    const current = gesture.current, list = container.current;
    if (!current?.active || !list) return;
    const element = document.elementFromPoint(current.x, current.y)?.closest("[data-order-task]") as HTMLElement | null;
    current.target = element && list.contains(element) && sameMonth(current.id, element.dataset.orderTask || "") ? element.dataset.orderTask || null : null;
    current.after = !!element && current.y > element.getBoundingClientRect().top + element.getBoundingClientRect().height / 2;
    setDrag(previous => previous?.id === current.id && previous.target === current.target && previous.after === current.after ? previous : { id: current.id, target: current.target, after: current.after });
  }
  useEffect(() => {
    const blur = () => cancel();
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && gesture.current) { event.preventDefault(); cancel(); } };
    window.addEventListener("blur", blur); window.addEventListener("keydown", escape);
    return () => { const current = gesture.current; gesture.current = null; release(current); window.removeEventListener("blur", blur); window.removeEventListener("keydown", escape); };
  }, []);
  useEffect(() => {
    if (!drag) return;
    let frame: number;
    function tick() {
      const current = gesture.current, list = container.current;
      if (!current?.active || !list) return;
      if (ghost.current) {
        const x = Math.max(8, Math.min(current.x + 12, window.innerWidth - ghost.current.offsetWidth - 8));
        const y = Math.max(8, Math.min(current.y + 16, window.innerHeight - ghost.current.offsetHeight - 8));
        ghost.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      }
      const rect = list.getBoundingClientRect();
      if (current.x >= rect.left && current.x <= rect.right && current.y >= rect.top && current.y <= rect.bottom) {
        if (current.y < 64) window.scrollBy(0, -12);
        else if (current.y > window.innerHeight - 64) window.scrollBy(0, 12);
        if (current.x < rect.left + 32) list.scrollLeft -= 12;
        else if (current.x > rect.right - 32) list.scrollLeft += 12;
      }
      locate(); frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [drag?.id]);

  async function persist(ids: string[], focusId: string) {
    if (lock.current || ids.join("\n") === tasks.map(task => task.id).join("\n")) return;
    lock.current = true; setSaving(true); setError(""); setMessage(""); setOptimistic(ids);
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/task-order`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ taskIds: ids, version }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível salvar a ordem. Tente novamente.");
      onReordered(result.taskIds, result.version); setMessage("Ordem das tarefas salva.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Não foi possível salvar a ordem. Tente novamente."); }
    finally {
      focusAfterSave.current = focusId;
      setOptimistic(null); setSaving(false); lock.current = false;
    }
  }
  function begin(event: PointerEvent<HTMLButtonElement>, id: string) {
    if (!editable || lock.current || gesture.current || event.button !== 0 || !event.isPrimary) return;
    event.stopPropagation(); event.currentTarget.focus();
    gesture.current = { pointerId: event.pointerId, id, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, active: false, target: null, after: false, initialIds: tasks.map(task => task.id).join("\n"), handle: event.currentTarget };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    current.x = event.clientX; current.y = event.clientY;
    if (!current.active && Math.hypot(current.x - current.startX, current.y - current.startY) >= 5) current.active = true;
    if (current.active) { event.preventDefault(); locate(); }
  }
  function finish(event: PointerEvent<HTMLButtonElement>) {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (current.active) {
      event.preventDefault(); event.stopPropagation(); locate(); ignoreClick.current = true;
      window.setTimeout(() => { ignoreClick.current = false; }, 100);
      const ids = tasks.map(task => task.id);
      if (current.initialIds !== ids.join("\n")) setError("A lista mudou enquanto você arrastava. Atualize as tarefas e tente novamente.");
      else if (current.target && current.target !== current.id) {
        const index = ids.filter(id => id !== current.id).indexOf(current.target) + (current.after ? 1 : 0);
        void persist(moveProjectTask(ids, current.id, index), current.id);
      }
    }
    cancel();
  }
  function interrupted(event: PointerEvent<HTMLButtonElement>) { if (gesture.current?.pointerId === event.pointerId) cancel(); }
  function shift(id: string, offset: number) {
    const ids = tasks.map(task => task.id);
    const group = ids.filter(candidate => sameMonth(id, candidate));
    const target = group[group.indexOf(id) + offset];
    if (!target) return;
    const index = ids.filter(candidate => candidate !== id).indexOf(target) + (offset > 0 ? 1 : 0);
    void persist(moveProjectTask(ids, id, index), id);
  }

  return <div>
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs text-gray-600">
      <p>{editable ? <>Arraste pela alça {byMonth ? "dentro do mês" : "para reorganizar"}.<span className="hidden sm:inline"> No teclado, use Alt + ↑ ou ↓.</span><span className="block sm:hidden">Deslize horizontalmente para ver as colunas.</span></> : "Tarefas na ordem definida para este projeto."}</p>
      {monthly && <button type="button" aria-pressed={byMonth} disabled={saving || !!drag} onClick={() => setByMonth(current => !current)} className="rounded border border-gray-200 px-2 py-1 text-xs hover:bg-gray-50 disabled:opacity-50">{byMonth ? "Ver ordem manual" : "Agrupar tarefas por mês"}</button>}
      <p role="status" aria-live="polite">{saving ? "Salvando ordem…" : drag ? "Arraste até a posição desejada. Esc cancela." : message}</p>
    </div>
    {error && <div role="alert" className="flex flex-wrap items-center gap-2 px-3 pb-2 text-sm text-red-700"><p>{error}</p><button type="button" className="rounded underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-accent" onClick={onReload}>Atualizar tarefas</button></div>}
    <div ref={container} role="region" aria-label="Tarefas do projeto" tabIndex={0} className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent">
      <TaskListHeader showClient={showClient} visibleColumns={columns} onVisibleColumnsChange={setColumns} reorderable={editable} />
      {groups.map(([month, items]) => <div key={month || "undated"}>
        {byMonth && <div className="flex items-center justify-between gap-3 border-b border-gray-100 bg-gray-50 px-3 py-2 text-xs">
          <button type="button" aria-expanded={!collapsedMonths[month]} onClick={() => setCollapsedMonths(current => ({ ...current, [month]: !current[month] }))} className="inline-flex items-center gap-2 font-semibold text-gray-800">
            {collapsedMonths[month] ? <ChevronRight size={15} /> : <ChevronDown size={15} />}{projectMonthLabel(month)} <span className="font-normal text-gray-500">{items.length} {items.length === 1 ? "tarefa" : "tarefas"}</span>
          </button>
          {editable && onAddTask && <button type="button" onClick={() => onAddTask(month)} className="inline-flex items-center gap-1 font-medium text-accent hover:underline" aria-label={`Adicionar tarefa em ${projectMonthLabel(month)}`}><Plus size={14} /> Adicionar tarefa</button>}
        </div>}
        {(!byMonth || !collapsedMonths[month]) && items.map((task, index) => <div key={task.id} data-order-task={task.id} className={`relative ${drag?.id === task.id ? "opacity-50" : ""}`}>
        {drag?.target === task.id && drag.id !== task.id && <div aria-hidden="true" className={`pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-accent ${drag.after ? "bottom-0" : "top-0"}`} />}
        <TaskRow task={task} users={users} showClient={showClient} visibleColumns={columns} onUpdated={onUpdated} onCloned={onCloned} onOpenDetail={onOpenDetail}
          orderHandle={editable ? <OrderHandle id={task.id} title={task.title} disabled={saving} first={index === 0} last={index === items.length - 1}
            onPointerDown={event => begin(event, task.id)} onPointerMove={move} onPointerUp={finish} onPointerCancel={interrupted}
            onShift={offset => shift(task.id, offset)} ignoreClick={ignoreClick} /> : undefined} />
        </div>)}
      </div>)}
    </div>
    {drag && createPortal(<div ref={ghost} aria-hidden="true" className="pointer-events-none fixed left-0 top-0 z-[150] w-64 max-w-[calc(100vw-16px)] break-words rounded-lg border border-gray-200 bg-white p-3 text-sm font-medium shadow-lg">{tasks.find(task => task.id === drag.id)?.title}</div>, document.body)}
  </div>;
}

function OrderHandle({ id, title, disabled, first, last, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onShift, ignoreClick }: {
  id: string; title: string; disabled: boolean; first: boolean; last: boolean;
  onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void; onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLButtonElement>) => void; onPointerCancel: (event: PointerEvent<HTMLButtonElement>) => void;
  onShift: (offset: number) => void; ignoreClick: { current: boolean };
}) {
  const anchor = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false);
  return <div className="w-6 shrink-0" onClick={event => event.stopPropagation()}>
    <button ref={anchor} data-order-handle={id} type="button" disabled={disabled} aria-label={`Reordenar ${title}`} aria-haspopup="dialog" aria-expanded={open} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" title="Arraste para reorganizar ou clique para mover"
      className="flex h-8 w-6 touch-none select-none items-center justify-center rounded text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50 cursor-grab active:cursor-grabbing"
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} onLostPointerCapture={onPointerCancel}
      onContextMenu={event => event.preventDefault()}
      onClick={() => { if (!ignoreClick.current) setOpen(current => !current); }} onKeyDown={event => {
        if (event.altKey && ["ArrowUp", "ArrowDown"].includes(event.key)) { event.preventDefault(); event.stopPropagation(); onShift(event.key === "ArrowUp" ? -1 : 1); }
      }}><GripVertical size={17} /></button>
    <Floating anchorRef={anchor} open={open} onClose={() => setOpen(false)} label={`Mover ${title}`} width={230} className="p-2">
      <p className="break-words px-3 py-2 text-sm font-medium text-gray-900">{title}</p>
      {[{ label: "Mover para cima", offset: -1, disabled: first, Icon: ArrowUp }, { label: "Mover para baixo", offset: 1, disabled: last, Icon: ArrowDown }].map(({ label, offset, disabled: edge, Icon }) => <button type="button" key={label} disabled={disabled || edge} className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40" onClick={() => { setOpen(false); onShift(offset); }}><Icon size={15} />{label}</button>)}
    </Floating>
  </div>;
}
