import { guardApiRequest } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { getServerAuth } from "@/lib/supabase/get-server-auth";
import { prisma } from "@/lib/prisma";
import { withMedia } from "@/lib/media";
import { canEdit } from "@/lib/permissions";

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
  if (body.deliveriesPerWeek !== undefined) data.deliveriesPerWeek = parseInt(body.deliveriesPerWeek);
  if (canManageFinance && body.installments !== undefined) data.installments = body.installments == null || body.installments === "" ? null : Number(body.installments);
  if (data.installments != null && (!Number.isInteger(data.installments) || Number(data.installments) < 1 || Number(data.installments) > 600)) return NextResponse.json({ error: "Quantidade de parcelas inválida." }, { status: 400 });
  if (body.startDate !== undefined) data.startDate = body.startDate ? new Date(body.startDate) : null;
  if (canManageFinance && body.dataPrimeiraParcela !== undefined) data.dataPrimeiraParcela = body.dataPrimeiraParcela ? new Date(body.dataPrimeiraParcela) : null;
  if (!canManageFinance) delete data.paymentMethod;

  if (body.clientId !== undefined) {
    if (typeof body.clientId !== "string" || !await prisma.client.findUnique({ where: { id: body.clientId }, select: { id: true } })) return NextResponse.json({ error: "Selecione um cliente válido." }, { status: 400 });
    data.clientId = body.clientId;
  }
  if (body.name !== undefined && (typeof body.name !== "string" || !body.name.trim() || body.name.length > 200)) return NextResponse.json({ error: "Informe um nome de até 200 caracteres." }, { status: 400 });
  if (body.status !== undefined && !["IN_PROGRESS", "COMPLETED", "CANCELLED", "CHURN"].includes(body.status)) return NextResponse.json({ error: "Status inválido." }, { status: 400 });
  for (const key of ["monthlyValue", "totalValue"] as const) if (canManageFinance && body[key] !== undefined && (!Number.isFinite(Number(body[key])) || Number(body[key]) < 0)) return NextResponse.json({ error: "Valor inválido." }, { status: 400 });

  const service = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"service-edit:" + params.id}))`;
    if (body.startDate !== undefined || body.contractMonths !== undefined) {
      const existing = await tx.service.findUniqueOrThrow({ where: { id: params.id } });
      const startDate = body.startDate !== undefined ? body.startDate ? new Date(body.startDate) : null : existing.startDate;
      const months = body.contractMonths !== undefined ? data.contractMonths as number | null : existing.contractMonths;
      if (startDate && !Number.isFinite(+startDate)) throw new Error("Data inválida.");
      const renewal = startDate && months ? new Date(startDate) : null;
      if (renewal) renewal.setUTCMonth(renewal.getUTCMonth() + months!);
      data.nextRenewal = renewal;
    }
    return tx.service.update({ where: { id: params.id }, data, include: { client: { select: { id: true, name: true } } } });
  });

  return NextResponse.json(await withMedia(service));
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
