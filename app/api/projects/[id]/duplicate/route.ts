import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { canEdit } from "@/lib/permissions";
import { workflowAuth, workflowError, text } from "@/lib/workflows/http";
import { orderProjectTasks, projectTaskOrderKey } from "@/lib/project-task-order";
import { projectMonth, projectMonthOffset, validProjectMonth } from "@/lib/project-months";
import { addCalendarMonths, dayInMonth } from "@/lib/card-invoices";
import { dateKeyToUTCDate } from "@/lib/dates";
import { resetChecklistForClone } from "@/lib/task-transfer";
import { taskCategory } from "@/lib/task-category";
import { loadCompactProjects } from "@/lib/fast-task-reads";
import { createProjectTaskRules, projectTaskRules } from "@/lib/project-recurrence";

export const maxDuration = 60;

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const access = await workflowAuth(req, "/api/projects/[id]/duplicate");
  if (access.response) return access.response;
  const auth = access.auth!;
  if (!canEdit(auth, "tarefas")) return Response.json({ error: "Você precisa de permissão para editar tarefas." }, { status: 403 });

  try {
    const { id } = await context.params;
    const body = await req.json();
    const name = text(body.name, 200, true);
    const month = text(body.month, 7);
    const requestId = text(body.requestId, 36, true);
    if (month && !validProjectMonth(month)) throw new Error("Selecione um mês válido.");
    if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(requestId)) throw new Error("Identificador de duplicação inválido.");
    const key = `project-duplicate:${auth.id}:${id}:${requestId}`;

    const newProjectId = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
      const previous = await tx.workflowRun.findUnique({ where: { key } });
      if (previous?.resultId) return previous.resultId;
      const project = await tx.project.findUniqueOrThrow({ where: { id }, include: { tasks: { include: { assignees: { select: { userId: true } } }, orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }, { id: "asc" }] } } });
      const setting = await tx.workflowSetting.findUnique({ where: { key: projectTaskOrderKey(id) } });
      const tasks = orderProjectTasks(project.tasks, setting?.value);
      const rules = body.copyRecurrences === false ? new Map() : await projectTaskRules(tx, tasks);
      const datedMonths = tasks.flatMap(task => [projectMonth(task.dueDate), projectMonth(task.publishDate), projectMonth(task.startDate)]).filter(Boolean).sort();
      const sourceMonth = projectMonth(project.dueDate) || datedMonths[0];
      const offset = month && sourceMonth ? projectMonthOffset(sourceMonth, month) : 0;
      const shift = (date: Date | null) => {
        if (!date || !offset) return date;
        const shifted = addCalendarMonths(date, offset);
        if (!validProjectMonth(shifted.slice(0, 7)) || !/^\d{4}-\d{2}-\d{2}$/.test(shifted)) throw new Error("Uma das datas fica fora do calendário permitido.");
        return dateKeyToUTCDate(shifted);
      };
      const dueDate = project.dueDate ? shift(project.dueDate) : month ? dateKeyToUTCDate(dayInMonth({ year: Number(month.slice(0, 4)), month: Number(month.slice(5, 7)) }, 31)) : null;

      const copy = await tx.project.create({ data: { name, description: project.description, clientId: project.clientId, color: project.color, dueDate, kind: "GERAL", status: "EM_ANDAMENTO", createdById: auth.id }, select: { id: true } });
      const rows: Prisma.TaskCreateManyInput[] = [];
      const assignees: Prisma.TaskAssigneeCreateManyInput[] = [];
      const copiedRules: Parameters<typeof createProjectTaskRules>[1] = [];
      for (const task of tasks) {
        const taskId = randomUUID();
        const originalExtra = task.extraFields && typeof task.extraFields === "object" && !Array.isArray(task.extraFields) ? task.extraFields : {};
        const extra = { ...originalExtra, taskCategory: taskCategory({ ...task, extraFields: originalExtra }) };
        // Imported identities and automation/submission references belong to the original.
        for (const field of ["monday", "materialSubmission", "recurrenceSource", "relationshipFollowUp", "weeklyCheckin", "socialPublication"]) delete (extra as Record<string, unknown>)[field];
        const due = shift(task.dueDate);
        rows.push({ id: taskId, projectId: copy.id, clientId: project.clientId || task.clientId, createdById: auth.id, title: task.title, description: task.description,
          type: task.type, priority: task.priority, area: task.area, status: "PENDING", isExtra: task.isExtra,
          startDate: shift(task.startDate), dueDate: due, publishDate: shift(task.publishDate), estimatedTime: task.estimatedTime,
          labelIds: task.labelIds, tags: task.tags, checklist: task.checklist == null ? Prisma.JsonNull : resetChecklistForClone(task.checklist) as Prisma.InputJsonValue,
          extraFields: extra });
        assignees.push(...task.assignees.map(({ userId }) => ({ taskId, userId })));
        copiedRules.push({ id: taskId, dueDate: due, rule: rules.get(task.id) });
      }
      if (rows.length) {
        await tx.task.createMany({ data: rows });
        if (assignees.length) await tx.taskAssignee.createMany({ data: assignees });
        await createProjectTaskRules(tx, copiedRules, auth.id, date => shift(dateKeyToUTCDate(date))!.toISOString().slice(0, 10));
        await tx.workflowSetting.create({ data: { key: projectTaskOrderKey(copy.id), value: { taskIds: rows.map(task => task.id!), version: 1 } } });
      }
      await tx.workflowRun.create({ data: { key, resultId: copy.id } });
      return copy.id;
    }, { timeout: 30000 });
    const [project] = await loadCompactProjects(null, newProjectId);
    return project ? Response.json({ ...project, tasksLoaded: true }, { status: 201 }) : Response.json({ error: "Projeto duplicado não encontrado." }, { status: 404 });
  } catch (error) { return workflowError(error); }
}
