import { guardApiRequest } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { getServerAuth } from "@/lib/supabase/get-server-auth";
import { prisma } from "@/lib/prisma";
import { addDaysToKey, dateKeyToUTCDate, dateKeyToUTCEndOfDay, getCurrentWeekRange, getTodayKey, toDateKey } from "@/lib/dates";
import { TASK_COMPACT_INCLUDE, TASK_INCLUDE } from "@/lib/task-transfer";
import { applyMedia, loadMediaIndex } from "@/lib/media";
import { canView } from "@/lib/permissions";
import { reconcileAsaasCharges } from '@/lib/asaas-reconciliation';

export const dynamic = "force-dynamic";

async function operationOverview(week: { start: string; end: string }, today: string, socialVisible: boolean) {
  const active = { notIn: ["COMPLETED", "CANCELLED"] as const };
  const starts = Array.from({ length: 8 }, (_, index) => addDaysToKey(week.start, (index - 7) * 7));
  const [open, inReview, scheduled, due, agenda, history] = await Promise.all([
    prisma.task.count({ where: { status: { notIn: [...active.notIn] } } }),
    prisma.task.count({ where: { status: "IN_REVIEW" } }),
    socialVisible ? prisma.socialPost.count({ where: { status: "SCHEDULED" } }) : Promise.resolve(null),
    prisma.task.groupBy({
      by: ["status", "type"],
      where: { dueDate: { gte: dateKeyToUTCDate(week.start), lte: dateKeyToUTCEndOfDay(week.end) }, status: { not: "CANCELLED" } },
      _count: { _all: true },
    }),
    prisma.task.findMany({
      where: { dueDate: { gte: dateKeyToUTCDate(today), lte: dateKeyToUTCEndOfDay(today) }, status: { notIn: [...active.notIn] } },
      take: 6, orderBy: [{ priority: "desc" }, { title: "asc" }],
      select: { id: true, title: true, status: true, client: { select: { name: true } } },
    }),
    prisma.$queryRaw<Array<{ start: string; count: number }>>`
      SELECT to_char(date_trunc('week', "completedAt" - interval '3 hours'), 'YYYY-MM-DD') AS start, count(*)::int AS count
      FROM tasks
      WHERE status = 'COMPLETED' AND "completedAt" >= ${new Date(starts[0] + "T00:00:00-03:00")}
        AND "completedAt" < ${new Date(addDaysToKey(week.end, 1) + "T00:00:00-03:00")}
      GROUP BY 1`,
  ]);
  const counts = new Map(history.map(row => [row.start, row.count]));
  const groups = new Map<string, { type: string; total: number; completed: number }>();
  for (const row of due) {
    const type = row.type || "";
    const group = groups.get(type) ?? { type, total: 0, completed: 0 };
    group.total += row._count._all;
    if (row.status === "COMPLETED") group.completed += row._count._all;
    groups.set(type, group);
  }
  const types = [...groups.values()].sort((a, b) => b.total - a.total || a.type.localeCompare(b.type));
  return {
    open, inReview, scheduled, agenda,
    week: {
      total: types.reduce((total, row) => total + row.total, 0),
      completed: types.reduce((total, row) => total + row.completed, 0),
      types: types.slice(0, 3),
    },
    trend: starts.map(start => ({ start, completed: counts.get(start) ?? 0 })),
  };
}

/**
 * period = intervalo [from, to] em chaves YYYY-MM-DD. Se ausente, usa a semana
 * atual (segunda a domingo). "Previstas" usa dueDate; "concluídas no período"
 * usa completedAt (não updatedAt, que muda em qualquer edição do registro).
 */
export async function GET(req: NextRequest) {
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/dashboard");
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const section = searchParams.get("section") || "all";
  if (!["all", "operation", "finance"].includes(section)) return NextResponse.json({ error: "Seção inválida." }, { status: 400 });
  if (section === "finance" && !canView(auth, "financeiro")) return NextResponse.json({ error: "Sem permissão para visualizar o financeiro." }, { status: 403 });
  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");

  const defaultRange = getCurrentWeekRange();
  const fromKey = fromParam || defaultRange.start;
  const toKey = toParam || defaultRange.end;

  const rangeStart = dateKeyToUTCDate(fromKey);
  const rangeEnd = dateKeyToUTCEndOfDay(toKey);
  const todayStart = dateKeyToUTCDate(getTodayKey());
  const [currentYear, currentMonth] = getTodayKey().split("-").map(Number);
  const nextMonth = currentMonth === 12 ? 1 : currentMonth + 1;
  const nextYear = currentMonth === 12 ? currentYear + 1 : currentYear;
  const monthStart = dateKeyToUTCDate(`${currentYear}-${String(currentMonth).padStart(2, "0")}-01`);
  const monthEnd = dateKeyToUTCDate(`${nextYear}-${String(nextMonth).padStart(2, "0")}-01`);

  // Operational data must not wait for reconciliation with an external provider.
  const [pending, inProgress, overdue, completedInRange, upcomingRenewals, nextDeliveries, overview] = section === "finance" ? [0, 0, 0, 0, [], [], undefined] as const : await Promise.all([
    prisma.task.count({ where: { status: "PENDING" } }),
    prisma.task.count({ where: { status: "IN_PROGRESS" } }),
    prisma.task.count({
      where: { dueDate: { lt: todayStart }, status: { notIn: ["COMPLETED", "CANCELLED"] } },
    }),
    prisma.task.count({
      where: { status: "COMPLETED", completedAt: { gte: rangeStart, lte: rangeEnd } },
    }),
    prisma.client.findMany({
      where: { renewalDate: { gte: todayStart, lte: new Date(todayStart.getTime() + 30 * 24 * 60 * 60 * 1000) } },
      select: { id: true, name: true, renewalDate: true },
      orderBy: { renewalDate: "asc" },
    }),
    prisma.task.findMany({
      where: { status: { notIn: ["COMPLETED", "CANCELLED"] }, dueDate: { gte: rangeStart, lte: rangeEnd } },
      include: section === "operation" ? TASK_COMPACT_INCLUDE : TASK_INCLUDE,
      orderBy: { dueDate: "asc" }, take: 12,
    }),
    operationOverview(defaultRange, getTodayKey(), canView(auth, "publicacoes")).catch(error => {
      console.error("Dashboard overview failed", error instanceof Error ? error.name : "UnknownError");
      return undefined;
    }),
  ]);

  let financialSummary = null;
  if (section !== "operation" && canView(auth, "financeiro")) {
    const synchronization=await reconcileAsaasCharges().catch(()=>({configured:true,checked:0,updated:0,failed:1,conflicts:0,remaining:0,finishedAt:new Date().toISOString()}));
    await prisma.receivable.updateMany({
      where: { asaasPaymentId: { not: null }, status: "PENDING", dueDate: { lt: todayStart },OR:[{asaasStatus:null},{asaasStatus:{not:'DELETED'}}] },
      data: { status: "OVERDUE" },
    });

    const [paid, pendingReceivables, overdueReceivables, upcomingReceivables, fixed, variableExpenses, investments] = await Promise.all([
      prisma.receivable.findMany({
        where: {
          asaasPaymentId: { not: null },
          status: "PAID",
          OR: [
            { revenueCompetenceMonth: currentMonth, revenueCompetenceYear: currentYear },
            { revenueCompetenceMonth: null, revenueCompetenceYear: null, paidDate: { gte: monthStart, lt: monthEnd } },
          ],
        },
        select: { amount: true },
      }),
      prisma.receivable.findMany({
        where: { asaasPaymentId: { not: null }, status: "PENDING", month: currentMonth, year: currentYear,OR:[{asaasStatus:null},{asaasStatus:{not:'DELETED'}}] },
        select: { amount: true },
      }),
      prisma.receivable.findMany({
        where: { asaasPaymentId: { not: null }, status: "OVERDUE",OR:[{asaasStatus:null},{asaasStatus:{not:'DELETED'}}] },
        select: { amount: true, dueDate: true, clientId: true, client: { select: { id: true, name: true } } },
        orderBy: { dueDate: "asc" },
      }),
      prisma.receivable.findMany({
        where: { asaasPaymentId: { not: null }, status: "PENDING", dueDate: { gte: todayStart },OR:[{asaasStatus:null},{asaasStatus:{not:'DELETED'}}] },
        select: { id: true, amount: true, dueDate: true, client: { select: { id: true, name: true } } },
        orderBy: { dueDate: "asc" },
        take: 8,
      }),
      prisma.fixedExpense.findMany({ select: { amount: true } }),
      prisma.variableExpense.findMany({ where: { date: { gte: monthStart, lt: monthEnd } }, select: { amount: true } }),
      prisma.investment.findMany({ where: { date: { gte: monthStart, lt: monthEnd }, expenses: { none: {} } }, select: { amount: true } }),
    ]);

    const received = paid.reduce((sum, item) => sum + item.amount, 0);
    const pendingValue = pendingReceivables.reduce((sum, item) => sum + item.amount, 0);
    const overdueValue = overdueReceivables.reduce((sum, item) => sum + item.amount, 0);
    const expenses = [...fixed, ...variableExpenses, ...investments].reduce((sum, item) => sum + item.amount, 0);
    const overdueByClient = new Map<string, { id: string; name: string; amount: number; dueDate: Date }>();
    overdueReceivables.forEach((item) => {
      const current = overdueByClient.get(item.clientId);
      if (current) current.amount += item.amount;
      else overdueByClient.set(item.clientId, { ...item.client, amount: item.amount, dueDate: item.dueDate });
    });
    financialSummary = {
      synchronization,
      month: currentMonth,
      year: currentYear,
      received,
      pending: pendingValue,
      overdue: overdueValue,
      expenses,
      result: received - expenses,
      overdueClients: Array.from(overdueByClient.values()).slice(0, 5),
      upcomingCharges: upcomingReceivables.map((item) => ({
        id: item.id,
        amount: item.amount,
        dueDate: item.dueDate,
        client: item.client,
      })),
    };
  }

  const media = await loadMediaIndex({
    users: [...new Set(nextDeliveries.flatMap(task => [task.createdBy.id, ...task.assignees.map(a => a.user.id)]))],
    clients: [...new Set([...nextDeliveries.flatMap(task => task.client ? [task.client.id] : []), ...upcomingRenewals.map(client => client.id), ...(financialSummary?.overdueClients.map(client => client.id) ?? []), ...(financialSummary?.upcomingCharges.map(charge => charge.client.id) ?? [])])],
  });
  const decoratedFinance = financialSummary ? {
    ...financialSummary,
    overdueClients: applyMedia(financialSummary.overdueClients, media, "client"),
    upcomingCharges: financialSummary.upcomingCharges.map(charge => ({ ...charge, client: applyMedia(charge.client, media, "client") })),
  } : null;
  if (section === "finance") return NextResponse.json({ financialSummary: decoratedFinance }, { headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({
    range: { from: fromKey, to: toKey },
    stats: { pending, inProgress, overdue, completedInRange },
    overview,
    nextDeliveries: applyMedia(nextDeliveries.map((t) => ({ ...t, dueDateKey: toDateKey(t.dueDate) })), media),
    upcomingRenewals: applyMedia(upcomingRenewals, media, "client"),
    financialSummary: decoratedFinance,
  }, { headers: { "Cache-Control": "no-store" } });
}
