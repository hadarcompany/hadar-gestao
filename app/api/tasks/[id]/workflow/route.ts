import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { workflowAuth, workflowError } from "@/lib/workflows/http";
import { atLocal, localDay, nextOccurrence, parseRecurrence } from "@/lib/workflows/schedule";
import { hasGlobalTaskAccess } from "@/lib/api-policy";
type Context = { params: Promise<{ id: string }> };
const path = "/api/tasks/workflow";
export async function GET(req: Request, context: Context) {
  const { id } = await context.params;
  const access = await workflowAuth(req, path, id); if (access.response) return access.response;
  const task = await prisma.task.findUniqueOrThrow({ where: { id }, select: { workflowRuleId: true } });
  return Response.json(await prisma.workflowTaskRule.findFirst({ where: { OR: [{ seedTaskId: id }, ...(task.workflowRuleId ? [{ id: task.workflowRuleId }] : [])] } }));
}
export async function PUT(req: Request, context: Context) {
  const { id } = await context.params;
  const access = await workflowAuth(req, path, id); if (access.response) return access.response;
  try {
    const body = await req.json();
    const recurrence = parseRecurrence(body.recurrence);
    const leadMinutes = body.leadMinutes === null || body.leadMinutes === "" ? null : Number(body.leadMinutes);
    if (leadMinutes !== null && (!Number.isInteger(leadMinutes) || leadMinutes < 1 || leadMinutes > 43200)) throw new Error("Antecedência entre 1 minuto e 30 dias.");
    const dueTime = body.dueTime || "09:00";
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(dueTime)) throw new Error("Horário inválido.");
    const config = { recurrence, leadMinutes, dueTime } as unknown as Prisma.InputJsonValue;
    const result = await prisma.$transaction(async tx => {
      const task = await tx.task.findUniqueOrThrow({ where: { id } });
      const seedTaskId = task.workflowRuleId ? (await tx.workflowTaskRule.findUniqueOrThrow({ where: { id: task.workflowRuleId } })).seedTaskId : id;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"workflow:" + seedTaskId}))`;
      const old = await tx.workflowTaskRule.findUnique({ where: { seedTaskId } });
      if (old && old.createdById !== access.auth!.id && !hasGlobalTaskAccess(access.auth!, true)) throw new Error("Somente o criador da repetição ou um gestor de tarefas pode alterar a série.");
      if (body.expectedUpdatedAt && old?.updatedAt.toISOString() !== body.expectedUpdatedAt) throw new Error("A repetição mudou enquanto você editava. Atualize a lista e tente novamente.");
      const latest = old ? await tx.task.findUnique({ where: { id: old.latestTaskId } }) : task;
      const now = new Date();
      const scheduled = latest?.dueDate && recurrence ? atLocal(latest.dueDate.toISOString().slice(0, 10), recurrence.time) : null;
      const anchor = scheduled && scheduled > now ? scheduled : now;
      const nextAt = recurrence ? nextOccurrence(recurrence, anchor, latest?.status === "COMPLETED" ? latest.completedAt : null) : null;
      return tx.workflowTaskRule.upsert({ where: { seedTaskId }, create: { seedTaskId, createdById: access.auth!.id, latestTaskId: id, config, nextAt, enabled: body.enabled !== false }, update: { config, nextAt, latestTaskId: latest?.id || id, enabled: body.enabled !== false } });
    });
    return Response.json(result);
  } catch (error) { return workflowError(error); }
}

/** Pause only the rule flag: never overwrite a more recent schedule from a stale list. */
export async function PATCH(req: Request, context: Context) {
  const { id } = await context.params;
  const access = await workflowAuth(req, path, id); if (access.response) return access.response;
  try {
    const body = await req.json();
    if (typeof body.enabled !== "boolean" || typeof body.expectedUpdatedAt !== "string") throw new Error("Atualize a lista e tente novamente.");
    const result = await prisma.$transaction(async tx => {
      const task = await tx.task.findUniqueOrThrow({ where: { id }, select: { workflowRuleId: true } });
      const seedTaskId = task.workflowRuleId ? (await tx.workflowTaskRule.findUniqueOrThrow({ where: { id: task.workflowRuleId } })).seedTaskId : id;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"workflow:" + seedTaskId}))`;
      const rule = await tx.workflowTaskRule.findUniqueOrThrow({ where: { seedTaskId } });
      if (rule.createdById !== access.auth!.id && !hasGlobalTaskAccess(access.auth!, true)) throw new Error("Somente o criador da repetição ou um gestor de tarefas pode alterar a série.");
      if (rule.updatedAt.toISOString() !== body.expectedUpdatedAt) throw new Error("A repetição mudou. Atualize a lista e tente novamente.");
      if (!body.enabled) return tx.workflowTaskRule.update({ where: { id: rule.id }, data: { enabled: false } });
      const recurrence = parseRecurrence((rule.config as { recurrence?: unknown })?.recurrence);
      if (!recurrence) throw new Error("Esta tarefa não tem repetição configurada.");
      const latest = await tx.task.findUniqueOrThrow({ where: { id: rule.latestTaskId } });
      const now = new Date();
      if (recurrence.endDate && recurrence.endDate < localDay(now)) throw new Error("A repetição encerrou. Edite a data final antes de retomar.");
      const scheduled = latest.dueDate ? atLocal(latest.dueDate.toISOString().slice(0, 10), recurrence.time) : null;
      const nextAt = nextOccurrence(recurrence, scheduled && scheduled > now ? scheduled : now, latest.status === "COMPLETED" ? latest.completedAt : null);
      if (!nextAt && recurrence.mode !== "afterCompletion") throw new Error("A repetição encerrou. Edite os dias ou a data final antes de retomar.");
      return tx.workflowTaskRule.update({ where: { id: rule.id }, data: { enabled: true, nextAt } });
    });
    return Response.json(result);
  } catch (error) { return workflowError(error); }
}
