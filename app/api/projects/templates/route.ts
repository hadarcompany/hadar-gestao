import { prisma } from "@/lib/prisma";
import { workflowAuth, workflowError, text } from "@/lib/workflows/http";
import { Prisma } from "@prisma/client";
import { addDaysToKey } from "@/lib/dates";
import { withProjectTaskOrder } from "@/lib/projects-server";
import { randomUUID } from "node:crypto";
import { createProjectTaskRules, projectTaskRules, type ProjectTaskRule } from "@/lib/project-recurrence";
import { projectTaskOrderKey } from "@/lib/project-task-order";
import { newTaskWorkflow } from "@/lib/workflows/new-task-workflow";
const route = "/api/projects/templates";
interface TemplateTask { title: string; description: string | null; type: string | null; priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT"; area: string | null; offsetDays: number; checklist: Prisma.InputJsonValue; assigneeIds: string[]; rule?: ProjectTaskRule }
export async function GET(req: Request) {
  const access = await workflowAuth(req, route); if (access.response) return access.response;
  return Response.json(await prisma.projectTemplate.findMany({ orderBy: { name: "asc" } }));
}
export async function POST(req: Request) {
  const access = await workflowAuth(req, route); if (access.response) return access.response;
  try {
    const body = await req.json();
    if (body.action === "instantiate") {
      const template = await prisma.projectTemplate.findUniqueOrThrow({ where: { id: text(body.templateId, 100, true) } });
      const name = text(body.name, 300, true), startDate = text(body.startDate, 10, true);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || Number.isNaN(Date.parse(startDate))) throw new Error("Selecione a data inicial.");
      const requestId = text(body.requestId, 100, true);
      if (!/^[a-f\d-]{36}$/i.test(requestId)) throw new Error("Envio inválido.");
      const clientId = body.clientId ? text(body.clientId, 100, true) : null;
      if (clientId) await prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { id: true } });
      const key = `project-template:${access.auth!.id}:${requestId}`;
      const result = await prisma.$transaction(async tx => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
        const previous = await tx.workflowRun.findUnique({ where: { key } });
        if (previous?.resultId) return tx.project.findUniqueOrThrow({ where: { id: previous.resultId } });
        const tasks = template.tasks as unknown as TemplateTask[];
        const validUsers = new Set((await tx.user.findMany({ select: { id: true } })).map(u => u.id));
        const copies = tasks.map(task => ({ task, id: randomUUID(), dueDate: new Date(addDaysToKey(startDate, task.offsetDays) + "T00:00:00Z") }));
        const project = await tx.project.create({ data: { name, description: template.description, clientId, createdById: access.auth!.id, tasks: { create: copies.map(({ task, id, dueDate }) => ({
          id, title: task.title, description: task.description, type: task.type, priority: task.priority, area: task.area, dueDate,
          checklist: task.checklist, clientId, createdById: access.auth!.id,
          assignees: { create: task.assigneeIds.filter(id => validUsers.has(id)).map(userId => ({ userId })) },
        })) } } });
        if (copies.length) {
          await tx.workflowSetting.create({ data: { key: projectTaskOrderKey(project.id), value: { taskIds: copies.map(copy => copy.id), version: 1 } } });
          if (body.copyRecurrences !== false) await createProjectTaskRules(tx, copies.map(({ task, id, dueDate }) => ({ id, dueDate, rule: task.rule })), access.auth!.id,
            (endDate, rule) => rule.endOffsetDays == null ? endDate : addDaysToKey(startDate, rule.endOffsetDays));
        }
        await tx.workflowRun.create({ data: { key, resultId: project.id } });
        return project;
      }, { timeout: 20000 });
      return Response.json(result, { status: 201 });
    }
    const name = text(body.name, 200, true), description = text(body.description, 4000);
    // An existing project is the visual template editor: tasks, checklists,
    // assignees and dates are copied as relative offsets, never completed state.
    const project = (await withProjectTaskOrder([await prisma.project.findUniqueOrThrow({ where: { id: text(body.projectId, 100, true) }, include: { tasks: { include: { assignees: true }, orderBy: { createdAt: "asc" } } } })]))[0];
    if (!project.tasks.length || project.tasks.length > 100) throw new Error("O modelo precisa ter entre 1 e 100 tarefas.");
    const anchor = Math.min(...project.tasks.filter(t => t.dueDate).map(t => +t.dueDate!));
    const rules = await projectTaskRules(prisma, project.tasks);
    const tasks = project.tasks.map(task => ({ title: task.title, description: task.description, type: task.type, priority: task.priority, area: task.area,
      offsetDays: task.dueDate && Number.isFinite(anchor) ? Math.round((+task.dueDate - anchor) / 86400000) : 0,
      checklist: Array.isArray(task.checklist) ? task.checklist.map(item => item && typeof item === "object" ? { ...item as object, checked: false } : item) : [],
      assigneeIds: task.assignees.map(a => a.userId),
      ...(rules.has(task.id) ? { rule: (() => {
        const rule = rules.get(task.id)!;
        const endDate = newTaskWorkflow(rule.config)?.recurrence.endDate;
        return { ...rule, endOffsetDays: endDate && Number.isFinite(anchor) ? Math.round((Date.parse(endDate) - anchor) / 86400000) : null };
      })() } : {}),
    }));
    const data = { name, description: description || project.description, tasks };
    return Response.json(body.id ? await prisma.projectTemplate.update({ where: { id: text(body.id, 100, true) }, data }) : await prisma.projectTemplate.create({ data: { ...data, createdById: access.auth!.id } }), { status: 201 });
  } catch (error) { return workflowError(error); }
}
export async function DELETE(req: Request) {
  const access = await workflowAuth(req, route); if (access.response) return access.response;
  try { const body = await req.json(); await prisma.projectTemplate.delete({ where: { id: text(body.id, 100, true) } }); return Response.json({ ok: true }); }
  catch (error) { return workflowError(error); }
}
