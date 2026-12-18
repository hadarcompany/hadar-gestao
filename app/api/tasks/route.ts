import { guardApiRequest } from "@/lib/api-guard";
import { TASK_INCLUDE } from "@/lib/task-transfer";
import { areaForType } from "@/lib/areas";
import { NextRequest, NextResponse } from "next/server";
import { getServerAuth } from "@/lib/supabase/get-server-auth";
import { prisma } from "@/lib/prisma";
import { withMedia } from "@/lib/media";
import { hasGlobalTaskAccess } from "@/lib/api-policy";
import { TASK_FIELDS, pickWritableFields } from "@/lib/security-input";
import { labelAssignment, labelIdsInput, notifyLabelAssignment } from "@/lib/workflows/label-assignment";
import { newTaskWorkflow, createTaskWorkflow } from "@/lib/workflows/new-task-workflow";
import { loadCompactTasks } from "@/lib/fast-task-reads";
import { taskClientForProject } from "@/lib/project-client";

export async function GET(req: NextRequest) {
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/tasks");
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const clientId = searchParams.get("clientId");
  const priority = searchParams.get("priority");
  const assigneeId = searchParams.get("assigneeId");
  const sort = searchParams.get("sort") || "dueDate";
  const order = searchParams.get("order") || "asc";

  const where: Record<string, unknown> = {};
  if (status) where.status = status;
  if (searchParams.get("scope") === "active") {
    where.AND = [{ status: { notIn: ["COMPLETED", "CANCELLED"] } }];
  }
  if (clientId) where.clientId = clientId;
  if (priority) where.priority = priority;
  if (assigneeId) where.assignees = { some: { userId: assigneeId } };
  if (!hasGlobalTaskAccess(auth)) where.OR = [{ createdById: auth.id }, { assignees: { some: { userId: auth.id } } }];
  if (!["dueDate", "createdAt", "updatedAt", "title", "status", "priority", "startDate", "publishDate"].includes(sort) || !["asc", "desc"].includes(order)) {
    return NextResponse.json({ error: "Ordenação inválida." }, { status: 400 });
  }

  if (searchParams.get("summary") === "1") {
    const counts = await prisma.task.groupBy({ by: ["status"], where, _count: { _all: true } });
    return NextResponse.json(Object.fromEntries(counts.map(row => [row.status, row._count._all])));
  }

  if (searchParams.get("view") === "compact") return NextResponse.json(await loadCompactTasks({
    status, clientId, priority, assigneeId, active: searchParams.get("scope") === "active", sort, order,
    restrictedUserId: hasGlobalTaskAccess(auth) ? null : auth.id,
  }));

  const tasks = await prisma.task.findMany({
    where,
    include: TASK_INCLUDE,
    orderBy: { [sort]: order },
  });

  return NextResponse.json(await withMedia(tasks));
}

export async function POST(req: NextRequest) {
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/tasks");
  if (denied) return denied;

  let body: Record<string, any>;
  try { body = pickWritableFields(await req.json(), TASK_FIELDS); }
  catch { return NextResponse.json({ error: "Campos de tarefa inválidos." }, { status: 400 }); }
  const {
    title, type, description, status, priority,
    startDate, dueDate, publishDate, isExtra, estimatedTime, checklist,
    extraFields, tags, clientId, assigneeIds, area, projectId,
  } = body;

  let config: ReturnType<typeof newTaskWorkflow>, labels: string[];
  try { config = newTaskWorkflow(body.workflow); labels = body.labelIds === undefined ? [] : labelIdsInput(body.labelIds); }
  catch (error) { return NextResponse.json({ error: (error as Error).message }, { status: 400 }); }
  if (assigneeIds !== undefined && (!Array.isArray(assigneeIds) || assigneeIds.some((id: unknown) => typeof id !== "string" || !id))) return NextResponse.json({ error: "Responsáveis inválidos." }, { status: 400 });
  const task = await prisma.$transaction(async tx => {
    const inheritedClientId = await taskClientForProject(tx, projectId, clientId);
    const automatic = await labelAssignment(tx, [], labels);
    const assigned = automatic ?? [...new Set<string>(assigneeIds || [])];
    const task = await tx.task.create({
    data: {
      title,
      type: type || null,
      description: description || null,
      status: status || "PENDING",
      priority: priority || "MEDIUM",
      startDate: startDate ? new Date(startDate) : null,
      dueDate: dueDate ? new Date(dueDate) : null,
      publishDate: publishDate ? new Date(publishDate) : null,
      isExtra: !!isExtra,
      area: area || areaForType(type),
      projectId: projectId || null,
      estimatedTime: estimatedTime ? parseFloat(estimatedTime) : null,
      checklist: checklist || null,
      extraFields: extraFields || null,
      tags: tags || [],
      labelIds: labels,
      completedAt: status === "COMPLETED" ? new Date() : null,
      clientId: inheritedClientId,
      createdById: auth.id,
      descriptionUpdatedById: description ? auth.id : null,
      descriptionUpdatedAt: description ? new Date() : null,
      assignees: {
        create: assigned.map((userId: string) => ({ userId })),
      },
    },
    include: TASK_INCLUDE,
  });

    if (config) await createTaskWorkflow(tx, task, auth.id, config);
    if (automatic) await notifyLabelAssignment(tx, task, automatic, []);
    return task;
  }, { timeout: 15000 });

  if (task.description) {
    try {
      const { notifyMentions } = await import("@/lib/notifications");
      await notifyMentions({ content: task.description, authorId: auth.id, task });
    } catch (e) {
      console.error("Falha ao notificar menções:", e);
    }
  }

  return NextResponse.json(await withMedia(task), { status: 201 });
}
