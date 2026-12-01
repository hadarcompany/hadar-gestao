import { compactTask } from "@/lib/task-list";
import { guardApiRequest } from "@/lib/api-guard";
import { TASK_INCLUDE, TASK_COMPACT_INCLUDE } from "@/lib/task-transfer";
import { areaForType } from "@/lib/areas";
import { NextRequest, NextResponse } from "next/server";
import { getServerAuth } from "@/lib/supabase/get-server-auth";
import { prisma } from "@/lib/prisma";
import { withMedia } from "@/lib/media";
import { hasGlobalTaskAccess } from "@/lib/api-policy";
import { TASK_FIELDS, pickWritableFields } from "@/lib/security-input";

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

  const tasks = await prisma.task.findMany({
    where,
    include: searchParams.get("view") === "compact" ? TASK_COMPACT_INCLUDE : TASK_INCLUDE,
    ...(searchParams.get("view") === "compact" ? { omit: { description: true, checklist: true } } : {}),
    orderBy: { [sort]: order },
  });

  const result = searchParams.get("view") === "compact" ? tasks.map(compactTask) : tasks;
  return NextResponse.json(await withMedia(result));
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

  const task = await prisma.task.create({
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
      clientId: clientId || null,
      createdById: auth.id,
      descriptionUpdatedById: description ? auth.id : null,
      descriptionUpdatedAt: description ? new Date() : null,
      assignees: {
        create: (assigneeIds || []).map((userId: string) => ({ userId })),
      },
    },
    include: TASK_INCLUDE,
  });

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
