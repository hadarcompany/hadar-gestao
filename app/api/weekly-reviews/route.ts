import { guardApiRequest } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { getServerAuth } from "@/lib/supabase/get-server-auth";
import { prisma } from "@/lib/prisma";
import { withMedia } from "@/lib/media";
import { startOfWeek } from "date-fns";
import { instanceBrand } from "@/lib/instance-brand";
import { addDaysToKey } from "@/lib/dates";
import { CHECKIN_TASK_PREFIX, checkinTaskId, checkinWeeks, validCheckinWeek, weeklyPeriod } from "@/lib/weekly-checkin";
import { weeklyActivity, weeklyOverdueByMember } from "@/lib/weekly-checkin-server";
import { applyOverdueReasons, mergeOverdueTasks, savedOverdueTasks } from "@/lib/weekly-overdue";

const legacyReviewFields = {
  id: true, weekStart: true, howWasWeek: true, difficulties: true, improvements: true,
  tasksCompleted: true, userId: true, createdAt: true, updatedAt: true,
  user: { select: { id: true, name: true } },
} as const;

export async function GET(req: NextRequest) {
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/weekly-reviews");
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const weekParam = searchParams.get("week");
  const userId = searchParams.get("userId");

  if (instanceBrand() === "hadar" && searchParams.get("activity") === "1") {
    const current = checkinWeeks();
    const week = weekParam ? validCheckinWeek(weekParam) : auth.weeklyCheckin?.pendingWeek || current.week;
    if (!week || week > current.week) return NextResponse.json({ error: "Semana inválida." }, { status: 400 });
    const { start, nextDay } = weeklyPeriod(week);
    const pendingWeek = auth.weeklyCheckin?.pendingWeek ?? null;
    const canSubmit = (!pendingWeek || week === pendingWeek) &&
      ((week === current.week && current.open) || week === addDaysToKey(current.week, -7) || week === pendingWeek);
    const [mine, actions, overdue] = await Promise.all([
      prisma.weeklyReview.findFirst({ where: { weekStart: { gte: start, lt: nextDay }, userId: auth.id }, orderBy: { updatedAt: "desc" } }),
      weeklyActivity(week, auth.id),
      weeklyOverdueByMember(week, [auth.id]),
    ]);
    const saved = savedOverdueTasks(mine?.overdueTasks);
    return NextResponse.json({
      week, pendingWeek, canSubmit, mine, currentWeek: current.week,
      completed: actions.completed.map(({ id, title, completedAt }) => ({ id, title, completedAt })),
      transfers: actions.transfers,
      overdueTasks: mine && week !== current.week ? saved : mergeOverdueTasks(saved, overdue.get(auth.id) || []),
    });
  }

  const where: Record<string, unknown> = {};
  if (weekParam) where.weekStart = new Date(weekParam);
  if (auth.role !== "ADMIN") where.userId = auth.id;
  else if (userId) where.userId = userId;

  const reviews = await prisma.weeklyReview.findMany({
    where,
    select: legacyReviewFields,
    orderBy: { weekStart: "desc" },
  });

  return NextResponse.json(await withMedia(reviews));
}

export async function POST(req: NextRequest) {
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/weekly-reviews");
  if (denied) return denied;

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Resposta inválida." }, { status: 400 });
  const { howWasWeek, difficulties, improvements } = body;

  if (instanceBrand() === "hadar") {
    const current = checkinWeeks();
    const pendingWeek = auth.weeklyCheckin?.pendingWeek ?? null;
    const week = body.week ? validCheckinWeek(body.week) : pendingWeek || current.week;
    if (!week || (pendingWeek && week !== pendingWeek) ||
        (!(week === current.week && current.open) && week !== addDaysToKey(current.week, -7) && week !== pendingWeek))
      return NextResponse.json({ error: "Esta semana ainda não está disponível para envio." }, { status: 409 });
    if (![howWasWeek, difficulties, improvements].every(value => typeof value === "string" && value.trim() && value.length <= 5000))
      return NextResponse.json({ error: "Preencha os três campos com até 5.000 caracteres cada." }, { status: 400 });
    const { start, nextDay, activity } = weeklyPeriod(week);
    const review = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${checkinTaskId(week, auth.id)}))`;
      const previous = await tx.weeklyReview.findFirst({ where: { userId: auth.id, weekStart: { gte: start, lt: nextDay } }, orderBy: { updatedAt: "desc" } });
      const savedOverdue = savedOverdueTasks(previous?.overdueTasks);
      const currentOverdue = previous && week !== current.week
        ? []
        : (await weeklyOverdueByMember(week, [auth.id], tx)).get(auth.id) || [];
      const { rows, invalid } = applyOverdueReasons(mergeOverdueTasks(savedOverdue, currentOverdue), body.overdueReasons);
      if (invalid.length) return { invalid, overdueTasks: rows };
      const tasksCompleted = await tx.task.count({
        where: { status: "COMPLETED", completedAt: activity, assignees: { some: { userId: auth.id } }, NOT: { id: { startsWith: CHECKIN_TASK_PREFIX } } },
      });
      const data = {
        howWasWeek: howWasWeek.trim(), difficulties: difficulties.trim(), improvements: improvements.trim(), tasksCompleted,
        // Keep old answers identifiable when a historical review is edited.
        ...(previous && week !== current.week && !savedOverdue ? {} : { overdueTasks: rows }),
      };
      const saved = previous ? await tx.weeklyReview.update({ where: { id: previous.id }, data })
        : await tx.weeklyReview.create({ data: { ...data, userId: auth.id, weekStart: start } });
      await tx.task.updateMany({
        where: { id: checkinTaskId(week, auth.id), status: { not: "COMPLETED" } },
        data: { status: "COMPLETED", completedAt: new Date() },
      });
      return { saved };
    });
    if ("invalid" in review) return NextResponse.json({
      error: "Informe uma justificativa de até 1.000 caracteres para cada tarefa indicada.",
      overdueTasks: review.overdueTasks, missingTaskIds: review.invalid,
    }, { status: 422 });
    return NextResponse.json(review.saved, { status: 201 });
  }

  const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });

  const mondayStart = new Date(weekStart);
  mondayStart.setHours(0, 0, 0, 0);
  const sundayEnd = new Date(weekStart);
  sundayEnd.setDate(sundayEnd.getDate() + 6);
  sundayEnd.setHours(23, 59, 59, 999);

  const tasksCompleted = await prisma.task.count({
    where: {
      status: "COMPLETED",
      assignees: { some: { userId: auth.id } },
      updatedAt: { gte: mondayStart, lte: sundayEnd },
    },
  });

  const review = await prisma.weeklyReview.upsert({
    where: {
      userId_weekStart: {
        userId: auth.id,
        weekStart: mondayStart,
      },
    },
    update: { howWasWeek, difficulties, improvements, tasksCompleted },
    create: {
      userId: auth.id,
      weekStart: mondayStart,
      howWasWeek,
      difficulties,
      improvements,
      tasksCompleted,
    },
    select: legacyReviewFields,
  });

  return NextResponse.json(await withMedia(review), { status: 201 });
}
