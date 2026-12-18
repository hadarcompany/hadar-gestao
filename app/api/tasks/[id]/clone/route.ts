import { guardApiRequest } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { getServerAuth } from "@/lib/supabase/get-server-auth";
import { prisma } from "@/lib/prisma";
import { withMedia } from "@/lib/media";
import { resetChecklistForClone, TASK_INCLUDE } from "@/lib/task-transfer";
import { labelAssignment, notifyLabelAssignment } from "@/lib/workflows/label-assignment";
import { taskClientForProject } from "@/lib/project-client";

/** Clona uma tarefa como registro independente: novo id, começa PENDING,
 * sem histórico de transferência, notificações ou dados de conclusão. */
export async function POST(req: NextRequest, { params: routeParams }: { params: Promise<{ id: string }> }) {
  const params = await routeParams;
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/tasks/[id]/clone", params.id);
  if (denied) return denied;

  const original = await prisma.task.findUnique({
    where: { id: params.id },
    include: { assignees: true },
  });
  if (!original) return NextResponse.json({ error: "Tarefa não encontrada" }, { status: 404 });

  const body = await req.json().catch(() => ({}));

  const clone = await prisma.$transaction(async tx => {
    const inheritedClientId = await taskClientForProject(tx, original.projectId, original.clientId);
    const automatic = await labelAssignment(tx, [], original.labelIds);
    const assigned = automatic ?? original.assignees.map(item => item.userId);
    const clone = await tx.task.create({
    data: {
      title: body.title ?? `${original.title} (cópia)`,
      type: original.type,
      description: original.description,
      status: "PENDING",
      priority: original.priority,
      startDate: original.startDate,
      dueDate: original.dueDate,
      publishDate: null,
      isExtra: false,
      checklist: original.checklist ? JSON.parse(JSON.stringify(resetChecklistForClone(original.checklist))) : null,
      extraFields: original.extraFields ?? undefined,
      tags: original.tags,
      labelIds: original.labelIds,
      area: original.area,
      projectId: original.projectId,
      clientId: inheritedClientId,
      createdById: auth.id,
      assignees: {
        create: (Array.isArray(body.assigneeIds) ? body.assigneeIds : original.assignees.map((a) => a.userId)).map(
          (userId: string) => ({ userId })
        ),
      },
    },
    include: TASK_INCLUDE,
  });

    if (automatic) await notifyLabelAssignment(tx, clone, automatic, []);
    return clone;
  }, { timeout: 15000 });

  return NextResponse.json(await withMedia(clone), { status: 201 });
}
