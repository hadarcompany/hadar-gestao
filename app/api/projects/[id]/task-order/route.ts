import { prisma } from "@/lib/prisma";
import { workflowAuth, workflowError } from "@/lib/workflows/http";
import { canEdit } from "@/lib/permissions";
import { projectTaskOrderKey, readProjectTaskOrder } from "@/lib/project-task-order";

class OrderConflict extends Error {}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const access = await workflowAuth(req, "/api/projects/[id]/task-order");
  if (access.response) return access.response;
  if (!canEdit(access.auth!, "tarefas")) return Response.json({ error: "Você precisa de permissão para editar tarefas para alterar a ordem do projeto." }, { status: 403 });
  try {
    const { id } = await context.params;
    const body = await req.json();
    if (!Number.isSafeInteger(body.version) || body.version < 0 || !Array.isArray(body.taskIds) || body.taskIds.length > 2000 || body.taskIds.some((value: unknown) => typeof value !== "string" || !value || value.length > 100) || new Set(body.taskIds).size !== body.taskIds.length) throw new Error("Ordem de tarefas inválida.");
    const key = projectTaskOrderKey(id);
    const result = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
      const project = await tx.project.findUniqueOrThrow({ where: { id }, select: { tasks: { select: { id: true } } } });
      const previous = await tx.workflowSetting.findUnique({ where: { key } });
      const order = readProjectTaskOrder(previous?.value);
      if (order.version !== body.version) throw new OrderConflict("A ordem do projeto foi atualizada. Atualize as tarefas antes de tentar novamente.");
      const actualIds = new Set(project.tasks.map(task => task.id));
      if (actualIds.size !== body.taskIds.length || body.taskIds.some((taskId: string) => !actualIds.has(taskId))) throw new OrderConflict("As tarefas deste projeto mudaram. Atualize a lista antes de reorganizar.");
      const value = { taskIds: body.taskIds as string[], version: order.version + 1 };
      await tx.workflowSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
      return value;
    });
    return Response.json(result);
  } catch (error) {
    if (error instanceof OrderConflict) return Response.json({ error: error.message }, { status: 409 });
    return workflowError(error);
  }
}
