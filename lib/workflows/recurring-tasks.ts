import type { Recurrence } from "./schedule";
import { atLocal } from "./schedule";

export type RecurringTask = {
  id: string; taskId: string; title: string; client: { id: string; name: string } | null;
  assignees: { id: string; name: string }[]; recurrence: Recurrence;
  enabled: boolean; nextAt: string | null; updatedAt: string; editable: boolean;
  nextOccurrenceAt?: string | null; nextAlreadyCreated?: boolean;
  taskStatus: string;
};

/** Calendar series survive cancelling one occurrence. Completion-based series need a completion. */
export function cancelledTaskBlocksRecurrence(recurrence: Recurrence, status: string) {
  return status === "CANCELLED" && recurrence.mode === "afterCompletion";
}

export function defaultTaskRecurrence(day: string): Recurrence {
  return { mode: "weekly", days: [new Date(`${day}T12:00:00Z`).getUTCDay()], intervalDays: 7, time: "09:00", endDate: null };
}

export function recurrenceFrequency(rule: Recurrence) {
  if (rule.mode === "afterCompletion") return `${rule.intervalDays} ${rule.intervalDays === 1 ? "dia" : "dias"} após concluir`;
  if (rule.mode === "monthly") return `Todo mês: ${rule.days.join(", ")}`;
  const days = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  return `Toda semana: ${rule.days.map(day => days[day]).join(", ")}`;
}

/** The worker cursor is a creation date; an existing future task can come first. */
export function nextPlannedOccurrence(recurrence: Recurrence, nextAt: Date | null, tasks: { dueDate: Date | null; status: string }[], now: Date) {
  let date = nextAt, alreadyCreated = false;
  for (const task of tasks) {
    if (!task.dueDate || ["COMPLETED", "CANCELLED"].includes(task.status)) continue;
    const scheduled = atLocal(task.dueDate.toISOString().slice(0, 10), recurrence.time);
    if (scheduled >= now && (!date || scheduled <= date)) { date = scheduled; alreadyCreated = true; }
  }
  return { nextOccurrenceAt: date?.toISOString() || null, nextAlreadyCreated: alreadyCreated };
}

export function recurrenceState(rule: Pick<RecurringTask, "enabled" | "nextAt" | "nextOccurrenceAt" | "recurrence" | "taskStatus">, today: string) {
  if (rule.recurrence.endDate && rule.recurrence.endDate < today) return "Encerrada";
  if (!rule.enabled) return "Pausada";
  if (cancelledTaskBlocksRecurrence(rule.recurrence, rule.taskStatus)) return "Tarefa cancelada";
  const upcoming = rule.nextOccurrenceAt === undefined ? rule.nextAt : rule.nextOccurrenceAt;
  if (!upcoming && rule.recurrence.mode === "afterCompletion") return "Aguarda conclusão";
  if (!upcoming) return "Encerrada";
  return "Ativa";
}
