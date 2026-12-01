import { prisma } from "@/lib/prisma";
import { atLocal, localDay, nextOccurrence, type Recurrence } from "./schedule";
import { Prisma } from "@prisma/client";

type Config = { recurrence: Recurrence | null; leadMinutes: number | null; dueTime: string };
export async function runWorkflowWorker(now = new Date()) {
  let cursor: string | undefined;
  let generated = 0, reminders = 0;
  do {
    const rules = await prisma.workflowTaskRule.findMany({ where: { enabled: true }, orderBy: { id: "asc" }, take: 100, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
    if (!rules.length) break;
    for (const entry of rules) {
      const counts = await prisma.$transaction(async tx => {
        const lock = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext(${"workflow:" + entry.seedTaskId})) AS locked`;
        if (!lock[0]?.locked) return { generated: 0, reminders: 0 };
        const rule = await tx.workflowTaskRule.findUnique({ where: { id: entry.id } });
        if (!rule?.enabled) return { generated: 0, reminders: 0 };
        const config = rule.config as unknown as Config;
        const task = await tx.task.findUnique({ where: { id: rule.latestTaskId }, include: { assignees: true } });
        if (!task || task.status === "CANCELLED") return { generated: 0, reminders: 0 };
        let sent = 0;
        if (task.dueDate && config.leadMinutes && task.status !== "COMPLETED") {
          const deadline = atLocal(task.dueDate.toISOString().slice(0, 10), config.dueTime);
          if (+now >= +deadline - config.leadMinutes * 60000 && +now <= +deadline) {
            for (const assignee of task.assignees) {
              const key = `reminder:${task.id}:${+deadline}:${config.leadMinutes}:${assignee.userId}`;
              const exists = await tx.notification.findUnique({ where: { dedupeKey: key }, select: { id: true } });
              if (!exists) {
                await tx.notification.create({ data: { userId: assignee.userId, type: "TASK_UPDATE", title: `Prazo se aproximando: ${task.title}`, body: `Entrega em ${task.dueDate.toISOString().slice(0, 10)} às ${config.dueTime} (Brasília).`, taskId: task.id, clientId: task.clientId, dedupeKey: key } });
                sent++;
              }
            }
          }
        }
        if (!config.recurrence) return { generated: 0, reminders: sent };
        let nextAt = rule.nextAt;
        if (!nextAt && config.recurrence.mode === "afterCompletion" && task.status === "COMPLETED") {
          nextAt = nextOccurrence(config.recurrence, now, task.completedAt);
          await tx.workflowTaskRule.update({ where: { id: rule.id }, data: { nextAt } });
        }
        if (!nextAt || nextAt > now) return { generated: 0, reminders: sent };
        const key = `occurrence:${rule.id}:${nextAt.toISOString()}`;
        if (await tx.workflowRun.findUnique({ where: { key } })) return { generated: 0, reminders: sent };
        const checklist = Array.isArray(task.checklist) ? task.checklist.map(item => typeof item === "object" && item ? { ...item as object, checked: false } : item) : Prisma.JsonNull;
        const extra = task.extraFields && typeof task.extraFields === "object" && !Array.isArray(task.extraFields) ? { ...task.extraFields, recurrenceSource: rule.id } : { recurrenceSource: rule.id };
        const created = await tx.task.create({ data: {
          title: task.title, description: task.description, type: task.type, priority: task.priority, area: task.area, projectId: task.projectId, clientId: task.clientId,
          createdById: rule.createdById, dueDate: new Date(localDay(nextAt) + "T00:00:00Z"), estimatedTime: task.estimatedTime, labelIds: task.labelIds,
          tags: task.tags, checklist: checklist as Prisma.InputJsonValue, extraFields: extra as Prisma.InputJsonValue, workflowRuleId: rule.id,
          assignees: { create: task.assignees.map(a => ({ userId: a.userId })) },
        } });
        await tx.workflowRun.create({ data: { key, resultId: created.id } });
        await tx.workflowTaskRule.update({ where: { id: rule.id }, data: { latestTaskId: created.id, nextAt: config.recurrence.mode === "afterCompletion" ? null : nextOccurrence(config.recurrence, nextAt) } });
        return { generated: 1, reminders: sent };
      }, { timeout: 20000 });
      generated += counts.generated; reminders += counts.reminders;
    }
    cursor = rules.length === 100 ? rules[rules.length - 1].id : undefined;
  } while (cursor);
  const { processCustomerQueue } = await import("./client-events");
  await processCustomerQueue();
  await prisma.workflowSetting.upsert({ where: { key: "worker-health" }, create: { key: "worker-health", value: { lastRun: now.toISOString(), generated, reminders } }, update: { value: { lastRun: now.toISOString(), generated, reminders } } });
  return { generated, reminders };
}
