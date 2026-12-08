import type { Recurrence } from "./schedule";

export type RecurringTask = {
  id: string; taskId: string; title: string; client: { id: string; name: string } | null;
  assignees: { id: string; name: string }[]; recurrence: Recurrence;
  enabled: boolean; nextAt: string | null; updatedAt: string; editable: boolean;
  taskStatus: string;
};

export function recurrenceFrequency(rule: Recurrence) {
  if (rule.mode === "afterCompletion") return `${rule.intervalDays} ${rule.intervalDays === 1 ? "dia" : "dias"} após concluir`;
  if (rule.mode === "monthly") return `Todo mês: ${rule.days.join(", ")}`;
  const days = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  return `Toda semana: ${rule.days.map(day => days[day]).join(", ")}`;
}

export function recurrenceState(rule: Pick<RecurringTask, "enabled" | "nextAt" | "recurrence" | "taskStatus">, today: string) {
  if (rule.recurrence.endDate && rule.recurrence.endDate < today) return "Encerrada";
  if (!rule.enabled) return "Pausada";
  if (rule.taskStatus === "CANCELLED") return "Tarefa cancelada";
  if (!rule.nextAt && rule.recurrence.mode === "afterCompletion") return "Aguarda conclusão";
  if (!rule.nextAt) return "Encerrada";
  return "Ativa";
}
