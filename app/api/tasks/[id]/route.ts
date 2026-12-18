import { guardApiRequest } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { getServerAuth } from "@/lib/supabase/get-server-auth";
import { prisma } from "@/lib/prisma";
import { withMedia } from "@/lib/media";
import { TASK_TEMPLATES, generateChecklist } from "@/lib/task-templates";
import { TASK_INCLUDE } from "@/lib/task-transfer";
import { TASK_CATEGORIES } from "@/lib/task-category";
import { areaForType } from "@/lib/areas";
import { TASK_UPDATE_FIELDS, pickWritableFields } from "@/lib/security-input";
import { labelAssignment, labelIdsInput, notifyLabelAssignment } from "@/lib/workflows/label-assignment";
import { taskClientForProject } from "@/lib/project-client";

export async function GET(_req: NextRequest, { params: routeParams }: { params: Promise<{ id: string }> }) {
  const params = await routeParams;
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, _req, "/api/tasks/[id]", params.id);
  if (denied) return denied;

  const task = await prisma.task.findUnique({
    where: { id: params.id },
    include: TASK_INCLUDE,
  });

  if (!task) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await withMedia(task));
}

export async function PATCH(req: NextRequest, { params: routeParams }: { params: Promise<{ id: string }> }) {
  const params = await routeParams;
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/tasks/[id]", params.id);
  if (denied) return denied;

  let body: Record<string, any>;
  try { body = pickWritableFields(await req.json(), TASK_UPDATE_FIELDS); }
  catch { return NextResponse.json({ error: "Campos de tarefa inválidos." }, { status: 400 }); }
  // Transferências usam /transfer; aqui ficam as edições diretas do formulário.
  const { assigneeIds, workflow, taskCategory, ...data } = body;
  if (workflow !== undefined) return NextResponse.json({ error: "Configure a repetição pela opção Repetição e lembretes." }, { status: 400 });

  if (taskCategory !== undefined && taskCategory !== "" && !TASK_CATEGORIES.some(category => category.value === taskCategory)) return NextResponse.json({ error: "Categoria inválida." }, { status: 400 });

  if (data.startDate !== undefined) data.startDate = data.startDate ? new Date(data.startDate) : null;
  if (data.dueDate !== undefined) data.dueDate = data.dueDate ? new Date(data.dueDate) : null;
  if (data.publishDate !== undefined) data.publishDate = data.publishDate ? new Date(data.publishDate) : null;
  if (data.area !== undefined) data.area = data.area || null;
  if (data.projectId !== undefined) data.projectId = data.projectId || null;
  if (data.labelIds !== undefined) {
    try { data.labelIds = labelIdsInput(data.labelIds); } catch { return NextResponse.json({ error: "Etiquetas inválidas." }, { status: 400 }); }
  }
  if (data.estimatedTime !== undefined) data.estimatedTime = data.estimatedTime === "" || data.estimatedTime === null ? null : parseFloat(data.estimatedTime);
  if (data.actualTime !== undefined) data.actualTime = data.actualTime === "" || data.actualTime === null ? null : parseFloat(data.actualTime);

  if (assigneeIds !== undefined && (!Array.isArray(assigneeIds) || assigneeIds.some((id: unknown) => typeof id !== "string" || !id))) return NextResponse.json({ error: "Responsáveis inválidos." }, { status: 400 });
  const { task, before } = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"task-edit:" + params.id}))`;
    const before = await tx.task.findUniqueOrThrow({ where: { id: params.id }, select: { status: true, description: true, extraFields: true, labelIds: true, projectId: true, clientId: true, assignees: { select: { userId: true } } } });
    const updateData: Record<string, unknown> = { ...data };
    const nextProjectId = data.projectId === undefined ? before.projectId : data.projectId;
    if (nextProjectId && (data.projectId !== undefined || data.clientId !== undefined || !before.clientId)) {
      updateData.clientId = await taskClientForProject(tx, nextProjectId, data.clientId === undefined ? before.clientId : data.clientId);
    }
    if (taskCategory !== undefined) {
      const extra = { ...((data.extraFields ?? before.extraFields ?? {}) as Record<string, unknown>) };
      if (taskCategory) extra.taskCategory = taskCategory; else delete extra.taskCategory;
      updateData.extraFields = extra;
    }
    if (data.status !== undefined && data.status !== before.status) updateData.completedAt = data.status === "COMPLETED" ? new Date() : null;
    if (data.description !== undefined && data.description !== before.description) { updateData.descriptionUpdatedById = auth.id; updateData.descriptionUpdatedAt = new Date(); }
    const automatic = data.labelIds !== undefined ? await labelAssignment(tx, before.labelIds, data.labelIds) : null;
    const assigned = automatic ?? (assigneeIds !== undefined ? [...new Set<string>(assigneeIds)] : null);
    if (assigned) {
      if (await tx.user.count({ where: { id: { in: assigned } } }) !== assigned.length) throw Error("Responsável não encontrado.");
      await tx.taskAssignee.deleteMany({ where: { taskId: params.id } });
      updateData.assignees = { create: assigned.map(userId => ({ userId })) };
    }
    const task = await tx.task.update({ where: { id: params.id }, data: updateData, include: TASK_INCLUDE });
    if (automatic) await notifyLabelAssignment(tx, task, automatic, before.assignees.map(item => item.userId));
    return { task, before };
  }, { timeout: 15000 });

  if (data.description !== undefined && data.description !== before?.description) {
    try {
      const { notifyMentions } = await import("@/lib/notifications");
      await notifyMentions({ content: task.description, previousContent: before?.description, authorId: auth.id, task });
    } catch (e) {
      console.error("Falha ao notificar menções:", e);
    }
  }

  // AUTOMAÇÃO: Calendário Editorial concluído → criar sub-tarefas de produção
  if (
    task.type === "calendario_editorial" &&
    before.status !== "COMPLETED" &&
    data.status === "COMPLETED" &&
    task.status === "COMPLETED"
  ) {
    await createEditorialSubTasks(task, auth.id);
  }

  return NextResponse.json(await withMedia(task));
}

async function createEditorialSubTasks(
  task: {
    id: string;
    clientId: string | null;
    extraFields: unknown;
    dueDate: Date | null;
    assignees: Array<{ userId: string }>;
  },
  createdById: string
) {
  const extra = (task.extraFields || {}) as Record<string, number>;
  const qtdReels = extra.qtd_reels || 0;
  const qtdCarrosseis = extra.qtd_carrosseis || 0;
  const qtdPostsAvulsos = extra.qtd_posts_avulsos || 0;
  const qtdCriativosTrafego = extra.qtd_criativos_trafego || 0;

  const baseDate = task.dueDate || new Date();
  const clientId = task.clientId;
  const assigneeIds = task.assignees.map((a) => a.userId);

  interface SubTask {
    type: string;
    templateKey: "reels" | "post_avulso" | "carrossel" | "criativo_trafego";
    count: number;
  }

  const subTasks: SubTask[] = [
    { type: "reels", templateKey: "reels", count: qtdReels },
    { type: "carrossel", templateKey: "carrossel", count: qtdCarrosseis },
    { type: "post_avulso", templateKey: "post_avulso", count: qtdPostsAvulsos },
    { type: "criativo_trafego", templateKey: "criativo_trafego", count: qtdCriativosTrafego },
  ];

  let dayOffset = 1;

  for (const sub of subTasks) {
    const template = TASK_TEMPLATES[sub.templateKey];
    for (let i = 0; i < sub.count; i++) {
      // Prazos são datas de calendário em meia-noite UTC; usar métodos locais
      // deslocaria o dia conforme o fuso do servidor.
      const dueDate = new Date(baseDate);
      dueDate.setUTCDate(dueDate.getUTCDate() + dayOffset);
      while (dueDate.getUTCDay() === 0 || dueDate.getUTCDay() === 6) {
        dueDate.setUTCDate(dueDate.getUTCDate() + 1);
      }
      dayOffset += 2;

      const clientName = task.clientId ? "" : "";
      await prisma.task.create({
        data: {
          title: `${template.label} ${i + 1}${clientName}`,
          type: sub.type,
          area: areaForType(sub.type),
          status: "PENDING",
          priority: "MEDIUM",
          dueDate,
          checklist: JSON.parse(JSON.stringify(generateChecklist(template.checklist))),
          tags: ["auto-gerada", "calendario-editorial"],
          clientId: clientId || undefined,
          createdById,
          assignees: {
            create: assigneeIds.map((userId) => ({ userId })),
          },
        },
      });
    }
  }
}

export async function DELETE(_req: NextRequest, { params: routeParams }: { params: Promise<{ id: string }> }) {
  const params = await routeParams;
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, _req, "/api/tasks/[id]", params.id);
  if (denied) return denied;

  await prisma.task.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
