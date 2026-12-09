import { guardApiRequest } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { getServerAuth } from "@/lib/supabase/get-server-auth";
import { prisma } from "@/lib/prisma";
import { withMedia } from "@/lib/media";
import { dateKeyToUTCDate, getTodayKey } from "@/lib/dates";
import { canEdit, canView } from "@/lib/permissions";
import { instanceBrand } from "@/lib/instance-brand";
import { contractInMonth, contractMonthsInput, contractRenewal, serviceCategoryInput } from "@/lib/service-contracts";
import { quickServiceAllowed, quickServiceInput, registerQuickService } from "@/lib/service-registration";
import { calendarDate } from "@/lib/card-invoices";
import { moneyInput } from "@/lib/finance-money";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/services");
  if (denied) return denied;
  const financialVisible = canView(auth, "financeiro");

  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type");
  const clientId = searchParams.get("clientId");

  const where: Record<string, unknown> = {};
  if (type) where.type = type;
  if (clientId) where.clientId = clientId;

  const todayKey = getTodayKey();
  const [year, month] = todayKey.split("-").map(Number);
  const today = dateKeyToUTCDate(todayKey);

  if (financialVisible) await prisma.receivable.updateMany({
    where: { asaasPaymentId: { not: null }, status: "PENDING", dueDate: { lt: today } },
    data: { status: "OVERDUE" },
  });

  const services = await prisma.service.findMany({
    where,
    include: {
      client: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const clientIds = [...new Set(services.map((service) => service.clientId))];
  const charges = financialVisible && clientIds.length > 0 ? await prisma.receivable.findMany({
    where: { clientId: { in: clientIds }, asaasPaymentId: { not: null }, month, year },
    select: { clientId: true, amount: true, status: true, asaasInvoiceUrl: true },
  }) : [];

  const financialByClient = new Map<string, { billed: number; paid: number; pending: number; overdue: number; chargeCount: number; invoiceUrl: string | null }>();
  charges.forEach((charge) => {
    const current = financialByClient.get(charge.clientId) || { billed: 0, paid: 0, pending: 0, overdue: 0, chargeCount: 0, invoiceUrl: null };
    current.billed += charge.amount;
    current.chargeCount += 1;
    if (charge.status === "PAID") current.paid += charge.amount;
    else if (charge.status === "OVERDUE") current.overdue += charge.amount;
    else current.pending += charge.amount;
    current.invoiceUrl ||= charge.asaasInvoiceUrl;
    financialByClient.set(charge.clientId, current);
  });

  const activeRecurring = services.filter((service) => service.type === "RECURRING" && service.status === "IN_PROGRESS" && (!service.fixedTerm || contractInMonth(service, todayKey.slice(0, 7))));
  const contractedByClient = new Map<string, number>();
  activeRecurring.forEach((service) => contractedByClient.set(service.clientId, (contractedByClient.get(service.clientId) || 0) + (service.monthlyValue || 0)));
  const enrichedServices = services.map((service) => {
    const financial = financialByClient.get(service.clientId) || { billed: 0, paid: 0, pending: 0, overdue: 0, chargeCount: 0, invoiceUrl: null };
    const contracted = contractedByClient.get(service.clientId) || 0;
    const status = financial.overdue > 0 ? "OVERDUE" : financial.pending > 0 ? "PENDING" : financial.paid > 0 ? "PAID" : "NOT_FOUND";
    if (!financialVisible) return {
      ...service,
      monthlyValue: null,
      totalValue: null,
      paymentMethod: null,
      installments: null,
      dataPrimeiraParcela: null,
      asaas: null,
    };
    return { ...service, asaas: { ...financial, status, contracted, difference: financial.billed - contracted } };
  });

  const contracted = activeRecurring.reduce((sum, service) => sum + (service.monthlyValue || 0), 0);
  const billed = charges.reduce((sum, charge) => sum + charge.amount, 0);
  const paid = charges.filter((charge) => charge.status === "PAID").reduce((sum, charge) => sum + charge.amount, 0);
  const pending = charges.filter((charge) => charge.status === "PENDING").reduce((sum, charge) => sum + charge.amount, 0);
  const overdue = charges.filter((charge) => charge.status === "OVERDUE").reduce((sum, charge) => sum + charge.amount, 0);
  const discrepancies = Array.from(contractedByClient.entries()).filter(([clientId, value]) => Math.abs((financialByClient.get(clientId)?.billed || 0) - value) >= 0.01).length;

  return NextResponse.json({
    services: await withMedia(enrichedServices),
    financialVisible,
    period: { month, year },
    asaasSummary: financialVisible ? { contracted, billed, paid, pending, overdue, discrepancies } : null,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/services");
  if (denied) return denied;
  const canManageFinance = canEdit(auth, "financeiro");

  const body = await req.json();

  if (body.quickClientName !== undefined) {
    if (!quickServiceAllowed(auth, instanceBrand())) return NextResponse.json({ error: "O cadastro rápido exige permissão de edição em Clientes e Financeiro." }, { status: 403 });
    try {
      const input = quickServiceInput(body);
      const service = await prisma.$transaction(tx => registerQuickService(tx, input), { timeout: 15000 });
      return NextResponse.json(service, { status: 201 });
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error && !error.name.startsWith("Prisma") ? error.message : "Não foi possível cadastrar o contrato. Confira os dados antes de tentar novamente." }, { status: 400 });
    }
  }

  if (!["RECURRING", "FREELANCER"].includes(body.type) || typeof body.clientId !== "string" || !await prisma.client.findUnique({ where: { id: body.clientId }, select: { id: true } })) return NextResponse.json({ error: "Selecione um tipo e um cliente válidos." }, { status: 400 });

  const data: Record<string, unknown> = {
    type: body.type,
    clientId: body.clientId,
  };

  try {
    if (body.category !== undefined) data.category = serviceCategoryInput(body.category);
    if (body.fixedTerm !== undefined) {
      if (typeof body.fixedTerm !== "boolean") throw new Error("Prazo fixo inválido.");
      data.fixedTerm = body.fixedTerm;
    }

  if (body.type === "RECURRING") {
    data.name = body.name;
    data.contractMonths = contractMonthsInput(body.contractMonths);
    if (canManageFinance) data.monthlyValue = body.monthlyValue === "" || body.monthlyValue == null ? null : moneyInput(body.monthlyValue, true);
    data.startDate = body.startDate ? new Date(`${calendarDate(body.startDate)}T00:00:00.000Z`) : null;
    if (data.fixedTerm && (!data.contractMonths || !data.startDate)) throw new Error("Contratos com prazo fixo exigem data de início e quantidade de meses.");
    data.metaAds = body.metaAds || false;
    data.googleAds = body.googleAds || false;
    data.deliveriesPerWeek = body.deliveriesPerWeek ? parseInt(body.deliveriesPerWeek) : null;
    data.deliveryTypes = body.deliveryTypes || [];

    if (body.startDate && body.contractMonths) {
      data.nextRenewal = contractRenewal(data.startDate as Date, data.contractMonths as number);
    }
  } else {
    data.freelancerType = body.freelancerType || null;
    data.freelancerTypeCustom = body.freelancerTypeCustom || null;
    if (canManageFinance) {
      data.totalValue = body.totalValue ? parseFloat(body.totalValue) : null;
      data.paymentMethod = body.paymentMethod || null;
      data.installments = body.installments ? parseInt(body.installments) : null;
      data.dataPrimeiraParcela = body.dataPrimeiraParcela ? new Date(body.dataPrimeiraParcela) : null;
    }
    data.status = body.status || "IN_PROGRESS";
  }
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Dados inválidos." }, { status: 400 }); }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const service = await prisma.service.create({
    data: data as any,
    include: {
      client: { select: { id: true, name: true } },
    },
  });

  return NextResponse.json(await withMedia(service), { status: 201 });
}
