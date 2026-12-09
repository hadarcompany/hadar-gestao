import { guardApiRequest } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { getServerAuth } from "@/lib/supabase/get-server-auth";
import { prisma } from "@/lib/prisma";
import { withMedia } from "@/lib/media";
import { canEdit, canView } from "@/lib/permissions";
import { contractRenewal, serviceCategoryInput } from "@/lib/service-contracts";
import { calendarDate } from "@/lib/card-invoices";

export async function PATCH(req: NextRequest, { params: routeParams }: { params: Promise<{ id: string }> }) {
  const params = await routeParams;
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/services/[id]");
  if (denied) return denied;
  const canManageFinance = canEdit(auth, "financeiro");

  const body = await req.json();
  if (!canManageFinance && ["monthlyValue", "totalValue", "paymentMethod", "installments", "dataPrimeiraParcela"].some(key => body[key] !== undefined)) return NextResponse.json({ error: "Sem permissão para alterar os dados financeiros do serviço." }, { status: 403 });
  const data: Record<string, unknown> = {};
  if (body.fixedTerm !== undefined) {
    if (typeof body.fixedTerm !== "boolean") return NextResponse.json({ error: "Prazo fixo inválido." }, { status: 400 });
    data.fixedTerm = body.fixedTerm;
  }
  if (body.category !== undefined) {
    try { data.category = serviceCategoryInput(body.category); }
    catch (error) { return NextResponse.json({ error: (error as Error).message }, { status: 400 }); }
  }

  const fields = [
    "name", "metaAds", "googleAds", "deliveryTypes", "freelancerType",
    "freelancerTypeCustom", "paymentMethod", "status",
  ];
  for (const f of fields) {
    if (body[f] !== undefined) data[f] = body[f];
  }
  if (body.contractMonths !== undefined) { const months = body.contractMonths === null || body.contractMonths === "" ? null : Number(body.contractMonths); if (months !== null && (!Number.isInteger(months) || months < 1 || months > 1200)) return NextResponse.json({ error: "Informe de 1 a 1200 meses." }, { status: 400 }); data.contractMonths = months; }
  if (canManageFinance && body.monthlyValue !== undefined) data.monthlyValue = body.monthlyValue == null || body.monthlyValue === "" ? null : Number(body.monthlyValue);
  if (canManageFinance && body.totalValue !== undefined) data.totalValue = body.totalValue == null || body.totalValue === "" ? null : Number(body.totalValue);
  if (body.deliveriesPerWeek !== undefined) {
    const count = body.deliveriesPerWeek == null || body.deliveriesPerWeek === "" ? null : Number(body.deliveriesPerWeek);
    if (count !== null && (!Number.isInteger(count) || count < 0 || count > 10000)) return NextResponse.json({ error: "Quantidade de entregas inválida." }, { status: 400 });
    data.deliveriesPerWeek = count;
  }
  if (canManageFinance && body.installments !== undefined) data.installments = body.installments == null || body.installments === "" ? null : Number(body.installments);
  if (data.installments != null && (!Number.isInteger(data.installments) || Number(data.installments) < 1 || Number(data.installments) > 600)) return NextResponse.json({ error: "Quantidade de parcelas inválida." }, { status: 400 });
  if (body.startDate !== undefined) {
    try { data.startDate = body.startDate ? new Date(`${calendarDate(body.startDate)}T00:00:00.000Z`) : null; }
    catch { return NextResponse.json({ error: "Data de início inválida." }, { status: 400 }); }
  }
  if (canManageFinance && body.dataPrimeiraParcela !== undefined) data.dataPrimeiraParcela = body.dataPrimeiraParcela ? new Date(body.dataPrimeiraParcela) : null;
  if (!canManageFinance) delete data.paymentMethod;

  if (body.clientId !== undefined) {
    if (typeof body.clientId !== "string" || !await prisma.client.findUnique({ where: { id: body.clientId }, select: { id: true } })) return NextResponse.json({ error: "Selecione um cliente válido." }, { status: 400 });
    data.clientId = body.clientId;
  }
  if (body.name !== undefined && (typeof body.name !== "string" || !body.name.trim() || body.name.length > 200)) return NextResponse.json({ error: "Informe um nome de até 200 caracteres." }, { status: 400 });
  if (body.status !== undefined && !["IN_PROGRESS", "COMPLETED", "CANCELLED", "CHURN"].includes(body.status)) return NextResponse.json({ error: "Status inválido." }, { status: 400 });
  for (const key of ["monthlyValue", "totalValue"] as const) if (canManageFinance && body[key] !== undefined && (!Number.isFinite(Number(body[key])) || Number(body[key]) < 0)) return NextResponse.json({ error: "Valor inválido." }, { status: 400 });

  try {
  const service = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"service-edit:" + params.id}))`;
    if (body.startDate !== undefined || body.contractMonths !== undefined || body.fixedTerm !== undefined) {
      const existing = await tx.service.findUniqueOrThrow({ where: { id: params.id } });
      const startDate = body.startDate !== undefined ? body.startDate ? new Date(body.startDate) : null : existing.startDate;
      const months = body.contractMonths !== undefined ? data.contractMonths as number | null : existing.contractMonths;
      const fixedTerm = body.fixedTerm !== undefined ? body.fixedTerm : existing.fixedTerm;
      if (fixedTerm && (!startDate || !months)) throw new Error("Contratos com prazo fixo exigem data de início e quantidade de meses.");
      if (startDate && !Number.isFinite(+startDate)) throw new Error("Data inválida.");
      data.nextRenewal = contractRenewal(startDate, months);
    }
    return tx.service.update({ where: { id: params.id }, data, include: { client: { select: { id: true, name: true } } } });
  });

  const visibleService = canView(auth, "financeiro") ? service : { ...service, monthlyValue: null, totalValue: null, paymentMethod: null, installments: null, dataPrimeiraParcela: null };
  return NextResponse.json(await withMedia(visibleService));
  } catch (error) { return NextResponse.json({ error: error instanceof Error && !error.name.startsWith("Prisma") ? error.message : "Não foi possível atualizar o contrato." }, { status: 400 }); }
}

export async function DELETE(req: NextRequest, { params: routeParams }: { params: Promise<{ id: string }> }) {
  const params = await routeParams;
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/services/[id]");
  if (denied) return denied;

  await prisma.service.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
