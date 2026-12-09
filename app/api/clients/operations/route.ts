import { prisma } from "@/lib/prisma";
import { workflowAuth, workflowError, text } from "@/lib/workflows/http";
import { reviewCycle } from "@/lib/workflows/schedule";
import { isAdmin, canView } from "@/lib/permissions";
import { operationFields, operationReviewState, REVIEW_STATUSES, safeOperationLink, validReviewDate } from "@/lib/client-operations";
import { getTodayKey } from "@/lib/dates";
import { bulkReview } from "@/lib/client-review-bulk";

export const maxDuration = 60;

const ROUTE = "/api/clients/operations";
export async function GET(req: Request) {
  const access = await workflowAuth(req, ROUTE); if (access.response) return access.response;
  const clientId = new URL(req.url).searchParams.get("clientId");
  if (clientId) return Response.json(await prisma.clientOperationReview.findMany({ where: { clientId }, orderBy: { checkedAt: "desc" }, take: 60 }));
  const financial = canView(access.auth!, "financeiro");
  const [clients, setting] = await Promise.all([
    prisma.client.findMany({ where: { status: { not: "INACTIVE" } }, select: { id: true, name: true, operations: true, _count: { select: { documents: true } }, services: { select: { id: true, name: true, type: true, status: true } }, ...(financial ? { receivables: { where: { status: { in: ["PENDING", "OVERDUE"] as ("PENDING" | "OVERDUE")[] } }, select: { status: true, dueDate: true } } } : {}) }, orderBy: { name: "asc" } }),
    prisma.workflowSetting.findUnique({ where: { key: "relationship-owner" } }),
  ]);
  return Response.json({ cycle: reviewCycle(), clients: clients.map(client => { const pending = (client as unknown as {receivables?:{status:string;dueDate:Date}[]}).receivables || []; const {receivables: _, ...safe} = client as typeof client & {receivables?:unknown}; return {...safe, serviceBilling: !financial ? "Sem acesso" : pending.some(r=>r.status === "OVERDUE" || r.dueDate.toISOString().slice(0,10) < new Date().toLocaleDateString("en-CA",{timeZone:"America/Sao_Paulo"})) ? "Em atraso" : pending.length ? "A vencer" : "Sem pendências"}; }), ownerId: (setting?.value as { userId?: string })?.userId || null });
}
export async function PATCH(req: Request) {
  const access = await workflowAuth(req, ROUTE); if (access.response) return access.response;
  const auth = access.auth!;
  try {
    const body = await req.json();
    if (body.action === "review-status") {
      const now = new Date();
      const operations = await bulkReview(prisma, body, auth.name, now, reviewCycle(now), getTodayKey());
      return Response.json({ operations, updated: operations.length });
    }
    if (body.action === "owner") {
      if (!isAdmin(auth)) return Response.json({ error: "Somente administradores configuram o responsável." }, { status: 403 });
      const userId = text(body.userId, 100, true);
      await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true } });
      await prisma.workflowSetting.upsert({ where: { key: "relationship-owner" }, create: { key: "relationship-owner", value: { userId } }, update: { value: { userId } } });
      return Response.json({ ok: true });
    }
    const clientId = text(body.clientId, 100, true);
    if (!Number.isSafeInteger(body.version) || body.version < 0) throw new Error("Atualize a tabela antes de salvar.");
    if (body.fields !== undefined && (!body.fields || typeof body.fields !== "object" || Array.isArray(body.fields))) throw new Error("Revise os campos informados.");
    if (body.checked !== undefined && typeof body.checked !== "boolean") throw new Error("Conferência inválida.");
    // One server-side cycle for the whole request, including requests crossing midnight.
    const now = new Date(), cycle = reviewCycle(now);
    const result = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"operations:" + clientId}))`;
      const client = await tx.client.findUniqueOrThrow({ where: { id: clientId }, select: { id: true, name: true } });
      const old = await tx.clientOperations.findUnique({ where: { clientId } });
      if ((old?.version || 0) !== body.version) throw new Error("Outra pessoa atualizou este cliente. Atualize a tabela antes de salvar.");
      // A confirmation-only request must not clear fields. Older clients must also
      // preserve links and any imported metadata they do not know about.
      const input = { ...operationFields(old?.fields), ...operationReviewState(old), ...body.fields };
      input.reviewStatus = text(input.reviewStatus, 40);
      input.reviewDate = text(input.reviewDate, 10);
      const statusChanged = body.fields && Object.hasOwn(body.fields, "reviewStatus");
      const dateChanged = body.fields && Object.hasOwn(body.fields, "reviewDate");
      let checked = typeof body.checked === "boolean" ? body.checked : null;
      if (statusChanged) {
        checked = input.reviewStatus !== "";
        if (checked && !input.reviewDate && !dateChanged) input.reviewDate = getTodayKey();
      } else if (dateChanged && input.reviewDate) {
        checked = true;
        if (!input.reviewStatus) input.reviewStatus = "conferido";
      } else if (!dateChanged && checked !== null) {
        // Keep older app versions compatible with the explicit status/date controls.
        input.reviewStatus = checked ? input.reviewStatus || "conferido" : "";
        input.reviewDate = checked ? input.reviewDate || getTodayKey() : "";
      }
      const fields = {
        ...input,
        reviewStatus: text(input.reviewStatus, 40), reviewDate: text(input.reviewDate, 10),
        observation: text(input.observation, 4000), channels: text(input.channels, 200),
        creditDueDay: input.creditDueDay == null || input.creditDueDay === "" ? null : Number(input.creditDueDay),
        paymentMethod: text(input.paymentMethod, 30), creditStatus: text(input.creditStatus, 30),
        budgetCents: input.budgetCents, temperature: text(input.temperature, 30),
        relationship: input.relationship === true,
        mentalMapUrl: text(input.mentalMapUrl, 2000), googleBusinessUrl: text(input.googleBusinessUrl, 2000),
      };
      if ((fields.reviewStatus && !REVIEW_STATUSES.some(status => status.value === fields.reviewStatus)) || !validReviewDate(fields.reviewDate)) throw new Error("Selecione um status e uma data de conferência válidos.");
      if ((fields.creditDueDay !== null && (!Number.isInteger(fields.creditDueDay) || fields.creditDueDay < 1 || fields.creditDueDay > 31)) || !Number.isSafeInteger(fields.budgetCents) || fields.budgetCents < 0) throw new Error("Dia de vencimento ou orçamento inválido.");
      if (!["", "cartao", "pix", "boleto"].includes(fields.paymentMethod) || !["", "regular", "pendente", "vencido"].includes(fields.creditStatus) || !["", "otimo", "bom", "ruim"].includes(fields.temperature)) throw new Error("Selecione uma opção válida.");
      for (const link of [fields.mentalMapUrl, fields.googleBusinessUrl]) if (link && !safeOperationLink(link)) throw new Error("Use um link completo começando com https:// ou http://, sem usuário e senha.");
      let relationshipTaskId = old?.relationshipTaskId || null;
      if (fields.relationship) {
        const open = relationshipTaskId ? await tx.task.findFirst({ where: { id: relationshipTaskId, status: { notIn: ["COMPLETED", "CANCELLED"] } }, select: { id: true } }) : null;
        if (!open) {
          const setting = await tx.workflowSetting.findUnique({ where: { key: "relationship-owner" } });
          const configured = (setting?.value as { userId?: string })?.userId;
          const owner = configured ? await tx.user.findUnique({ where: { id: configured }, select: { id: true } }) : process.env.INSTANCE_BRAND === "insider" ? await tx.user.findFirst({ where: { email: { equals: "gabriel@insidermidia.com.br", mode: "insensitive" } }, select: { id: true } }) : { id: auth.id };
          if (!owner) throw new Error("Configure o responsável pelo relacionamento antes de sinalizar.");
          const task = await tx.task.create({ data: { title: `Relacionamento: ${client.name}`, clientId, createdById: auth.id, type: "tarefa_generica", description: fields.observation || "Cliente sinalizado na tabela de acompanhamento.", extraFields: { taskCategory: "gestao_projetos", relationshipFollowUp: true }, assignees: { create: { userId: owner.id } } } });
          relationshipTaskId = task.id;
          await tx.notification.create({ data: { userId: owner.id, type: "TASK_UPDATE", title: `Acompanhar relacionamento: ${client.name}`, taskId: task.id, clientId, dedupeKey: `relationship:${task.id}` } });
        }
      }
      const review = checked === true ? { checkedCycle: cycle, checkedAt: now, checkedBy: auth.name } : checked === false ? { checkedCycle: null, checkedAt: null, checkedBy: null } : {};
      if (checked === true) await tx.clientOperationReview.upsert({ where: { clientId_cycle: { clientId, cycle } }, create: { clientId, cycle, checkedAt: now, checkedBy: auth.name, snapshot: fields }, update: { checkedAt: now, checkedBy: auth.name, snapshot: fields } });
      return tx.clientOperations.upsert({ where: { clientId }, create: { clientId, fields, relationshipTaskId, ...review, version: 1 }, update: { fields, relationshipTaskId, ...review, version: { increment: 1 } } });
    });
    return Response.json({ ...result, cycle });
  } catch (error) { return workflowError(error); }
}
