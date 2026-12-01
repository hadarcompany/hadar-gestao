import type { Prisma } from "@prisma/client";
import { atLocal, nextOccurrence, parseRecurrence } from "./schedule";
export function newTaskWorkflow(input: unknown) {
  if (input == null) return null;
  if (typeof input !== "object" || Array.isArray(input)) throw Error("Repetição inválida.");
  const value = input as Record<string, unknown>, recurrence = parseRecurrence(value.recurrence);
  if (!recurrence) return null;
  const leadMinutes = value.leadMinutes == null || value.leadMinutes === "" ? null : Number(value.leadMinutes);
  if (leadMinutes !== null && (!Number.isInteger(leadMinutes) || leadMinutes < 1 || leadMinutes > 43200)) throw Error("Lembrete inválido.");
  const dueTime = typeof value.dueTime === "string" ? value.dueTime : "09:00";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(dueTime)) throw Error("Horário inválido.");
  return { recurrence, leadMinutes, dueTime };
}
export async function createTaskWorkflow(tx: Prisma.TransactionClient, task: { id: string; dueDate: Date | null; completedAt: Date | null }, createdById: string, config: NonNullable<ReturnType<typeof newTaskWorkflow>>) {
  const now = new Date(), planned = task.dueDate ? atLocal(task.dueDate.toISOString().slice(0, 10), config.recurrence.time) : null;
  return tx.workflowTaskRule.create({ data: { seedTaskId: task.id, latestTaskId: task.id, createdById, config: { ...config } as unknown as Prisma.InputJsonValue, enabled: true, nextAt: nextOccurrence(config.recurrence, planned && planned > now ? planned : now, task.completedAt) } });
}
