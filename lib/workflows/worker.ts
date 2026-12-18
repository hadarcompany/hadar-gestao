import { prisma } from "@/lib/prisma";
import { atLocal, localDay, nextOccurrence, type Recurrence } from "./schedule";
import { Prisma } from "@prisma/client";
import { labelAssignment, notifyLabelAssignment } from "./label-assignment";
import { cancelledTaskBlocksRecurrence } from "./recurring-tasks";
import { createWeeklyCheckinTasks } from "@/lib/weekly-checkin-server";
import { addDaysToKey } from "@/lib/dates";
import { taskClientForProject } from "@/lib/project-client";

type Config = { recurrence: Recurrence | null; leadMinutes: number | null; dueTime: string };
// Ask PostgreSQL only for eligible work. Completed reminders are excluded in SQL,
// so large agencies cannot starve later tasks by repeatedly scanning the first page.
async function creationCandidates(now: Date) {
  return prisma.$queryRaw<{ id: string; seedTaskId: string }[]>`
    SELECT r.id, r."seedTaskId" FROM workflow_task_rules r
    JOIN tasks t ON t.id=r."latestTaskId"
    WHERE r.enabled AND (t.status <> 'CANCELLED' OR r.config->'recurrence'->>'mode' IN ('weekly','monthly')) AND (
      r."nextAt" <= ${now}
      OR (r."nextAt" IS NULL AND r.config->'recurrence'->>'mode'='afterCompletion' AND t.status='COMPLETED' AND t."completedAt" IS NOT NULL)
      OR ((r.config->>'leadMinutes')::int > 0 AND (
        ((r."nextAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')::date + COALESCE(r.config->>'dueTime','09:00')::time) AT TIME ZONE 'America/Sao_Paulo'
        - ((r.config->>'leadMinutes')::int * interval '1 minute')) <= ${now})
    ) ORDER BY r."nextAt" ASC NULLS LAST, r.id LIMIT 100`;
}
async function reminderCandidates(now: Date) {
  return prisma.$queryRaw<{ taskId: string; ruleId: string }[]>`
    WITH upcoming AS (
      SELECT t.id AS "taskId", r.id AS "ruleId", (r.config->>'leadMinutes')::int AS lead,
        ((t."dueDate"::date + COALESCE(r.config->>'dueTime','09:00')::time) AT TIME ZONE 'America/Sao_Paulo') AS deadline
      FROM workflow_task_rules r JOIN tasks t ON (t."workflowRuleId"=r.id OR t.id=r."seedTaskId")
      WHERE r.enabled AND t.status NOT IN ('COMPLETED','CANCELLED') AND t."dueDate" IS NOT NULL AND (r.config->>'leadMinutes')::int > 0
    ) SELECT u."taskId",u."ruleId" FROM upcoming u
    WHERE u.deadline >= ${now} AND u.deadline - (u.lead * interval '1 minute') <= ${now}
      AND EXISTS (SELECT 1 FROM task_assignees a WHERE a."taskId"=u."taskId" AND NOT EXISTS (
        SELECT 1 FROM notifications n WHERE n."dedupeKey"='reminder:'||u."taskId"||':'||(extract(epoch from u.deadline)*1000)::bigint::text||':'||u.lead::text||':'||a."userId"
      )) ORDER BY u.deadline,u."taskId" LIMIT 200`;
}
export async function runWorkflowWorker(now = new Date()) {
  const started = Date.now(); let generated = 0, reminders = 0;
  for (const entry of await creationCandidates(now)) {
    if (Date.now() - started > 70000) break;
    generated += await prisma.$transaction(async tx => {
      const lock = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext(${"workflow:" + entry.seedTaskId})) AS locked`;
      if (!lock[0]?.locked) return 0;
      const rule = await tx.workflowTaskRule.findUnique({ where: { id: entry.id } });
      if (!rule?.enabled) return 0;
      const config = rule.config as unknown as Config;
      if (!config.recurrence) return 0;
      const task = await tx.task.findUnique({ where: { id: rule.latestTaskId }, include: { assignees: true } });
      if (!task || cancelledTaskBlocksRecurrence(config.recurrence, task.status)) return 0;
      let nextAt = rule.nextAt;
      if (!nextAt && config.recurrence.mode === "afterCompletion" && task.status === "COMPLETED") {
        nextAt = nextOccurrence(config.recurrence, now, task.completedAt);
        await tx.workflowTaskRule.update({ where: { id: rule.id }, data: { nextAt, ...(nextAt === null && config.recurrence.endDate && localDay(now) > config.recurrence.endDate ? { enabled: false } : {}) } });
      }
      if (!nextAt) return 0;
      const noticeAt = config.leadMinutes ? new Date(+atLocal(localDay(nextAt), config.dueTime) - config.leadMinutes * 60000) : nextAt;
      if (nextAt > now && noticeAt > now) return 0;
      const key = `occurrence:${rule.id}:${nextAt.toISOString()}`;
      if (await tx.workflowRun.findUnique({ where: { key } })) return 0;
      const day = localDay(nextAt);
      const dueDate = new Date(day + "T00:00:00Z");
      const following = config.recurrence.mode === "afterCompletion" ? null : nextOccurrence(config.recurrence, nextAt);
      if (config.recurrence.mode !== "afterCompletion") {
        // An existing task in this series can be moved to the scheduled day.
        // A cancelled occurrence still occupies its day. Prefer an active copy if both exist.
        const existing = await tx.task.findFirst({
          where: {
            OR: [{ id: rule.seedTaskId }, { workflowRuleId: rule.id }],
            dueDate: { gte: dueDate, lt: new Date(addDaysToKey(day, 1) + "T00:00:00Z") },
          },
          orderBy: [{ status: "asc" }, { createdAt: "asc" }, { id: "asc" }],
          select: { id: true },
        });
        if (existing) {
          await tx.workflowRun.create({ data: { key, resultId: existing.id } });
          await tx.workflowTaskRule.update({ where: { id: rule.id }, data: { latestTaskId: existing.id, nextAt: following } });
          return 0;
        }
      }
      const checklist = Array.isArray(task.checklist) ? task.checklist.map(item => typeof item === "object" && item ? { ...item as object, checked: false } : item) : Prisma.JsonNull;
      const extra = task.extraFields && typeof task.extraFields === "object" && !Array.isArray(task.extraFields) ? { ...task.extraFields, recurrenceSource: rule.id } : { recurrenceSource: rule.id };
      const automatic = await labelAssignment(tx, [], task.labelIds);
      const assigned = automatic ?? task.assignees.map(a => a.userId);
      const inheritedClientId = await taskClientForProject(tx, task.projectId, task.clientId);
      const created = await tx.task.create({ data: {
        title: task.title, description: task.description, type: task.type, priority: task.priority, area: task.area, projectId: task.projectId, clientId: inheritedClientId,
        createdById: rule.createdById, dueDate, estimatedTime: task.estimatedTime, labelIds: task.labelIds,
        tags: task.tags, checklist: checklist as Prisma.InputJsonValue, extraFields: extra as Prisma.InputJsonValue, workflowRuleId: rule.id,
        assignees: { create: assigned.map(userId => ({ userId })) },
      } });
      if (automatic) await notifyLabelAssignment(tx, created, automatic, []);
      await tx.workflowRun.create({ data: { key, resultId: created.id } });
      await tx.workflowTaskRule.update({ where: { id: rule.id }, data: { latestTaskId: created.id, nextAt: following } });
      return 1;
    }, { timeout: 20000 });
  }
  // Reminders cover the seed AND every unfinished occurrence, not just the latest.
  for (const entry of await reminderCandidates(now)) {
    if (Date.now() - started > 85000) break;
    reminders += await prisma.$transaction(async tx => {
      const lock = await tx.$queryRaw<{locked:boolean}[]>`SELECT pg_try_advisory_xact_lock(hashtext(${"reminder:"+entry.taskId})) AS locked`;
      if (!lock[0]?.locked) return 0;
      const rule = await tx.workflowTaskRule.findUnique({where:{id:entry.ruleId}});
      const task = await tx.task.findUnique({where:{id:entry.taskId},include:{assignees:true}});
      if (!rule?.enabled || !task?.dueDate || ["COMPLETED","CANCELLED"].includes(task.status)) return 0;
      const config=rule.config as unknown as Config;
      if (!config.leadMinutes) return 0;
      const deadline=atLocal(task.dueDate.toISOString().slice(0,10),config.dueTime);
      if (+now < +deadline-config.leadMinutes*60000 || now > deadline) return 0;
      const sent=await tx.notification.createMany({data:task.assignees.map(a=>({userId:a.userId,type:"TASK_UPDATE" as const,title:`Prazo se aproximando: ${task.title}`,body:`Entrega em ${task.dueDate!.toISOString().slice(0,10)} às ${config.dueTime} (Brasília).`,taskId:task.id,clientId:task.clientId,dedupeKey:`reminder:${task.id}:${+deadline}:${config.leadMinutes}:${a.userId}`})),skipDuplicates:true});
      return sent.count;
    });
  }
  // Leave enough invocation time for the provider's bounded customer calls.
  if (Date.now()-started<15000) {const {processCustomerQueue}=await import("./client-events");await processCustomerQueue();}
  if (Date.now() - started < 85000) generated += await createWeeklyCheckinTasks(now);
  await prisma.workflowSetting.upsert({ where: { key: "worker-health" }, create: { key: "worker-health", value: { lastRun: now.toISOString(), generated, reminders } }, update: { value: { lastRun: now.toISOString(), generated, reminders } } });
  return { generated, reminders };
}
