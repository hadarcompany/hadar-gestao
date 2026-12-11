import { prisma } from "./prisma";
import { instanceBrand } from "./instance-brand";
import { CHECKIN_TASK_PREFIX, checkinTaskId, checkinWeeks, WEEKLY_CHECKIN_SETTING, weeklyPeriod } from "./weekly-checkin";
import { dateKeyFromDate } from "./dates";
import { weeklyOverdueCutoff, type WeeklyOverdueTask } from "./weekly-overdue";
import type { Prisma } from "@prisma/client";

export type CheckinSettings = { startedWeek: string; enabledSince: string | null; createdById: string };

export async function checkinSettings() {
  const setting = await prisma.workflowSetting.findUnique({ where: { key: WEEKLY_CHECKIN_SETTING } });
  return setting?.value as CheckinSettings | undefined;
}

export async function weeklyActivity(week: string, userId?: string) {
  const { activity } = weeklyPeriod(week);
  const [completed, transfers] = await Promise.all([
    prisma.task.findMany({
      where: { status: "COMPLETED", completedAt: activity, NOT: { id: { startsWith: CHECKIN_TASK_PREFIX } }, ...(userId ? { assignees: { some: { userId } } } : {}) },
      select: { id: true, title: true, completedAt: true, assignees: { select: { userId: true } } },
      orderBy: { completedAt: "desc" },
    }),
    prisma.taskTransferEvent.findMany({
      where: { createdAt: activity, ...(userId ? { performedById: userId } : {}) },
      select: { id: true, performedById: true, createdAt: true, toUserIds: true, task: { select: { id: true, title: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  const ids = [...new Set(transfers.flatMap(event => event.toUserIds))];
  const people = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const names = new Map(people.map(person => [person.id, person.name]));
  return {
    completed,
    transfers: transfers.map(event => ({
      id: event.id, performedById: event.performedById, createdAt: event.createdAt, title: event.task.title,
      recipients: event.toUserIds.map(id => names.get(id)).filter((name): name is string => !!name),
    })),
  };
}

export async function weeklyOverdueByMember(
  week: string, userIds: string[], database: Pick<Prisma.TransactionClient, "task"> = prisma, now = new Date(),
) {
  const grouped = new Map<string, WeeklyOverdueTask[]>();
  if (!userIds.length) return grouped;
  const { dueBefore, asOf, deadlinePassed } = weeklyOverdueCutoff(week, now);
  const assignment = { userId: { in: userIds }, assignedAt: { lte: asOf } };
  const rows = await database.task.findMany({
    where: {
      dueDate: { lt: dueBefore }, createdAt: { lte: asOf },
      NOT: { id: { startsWith: CHECKIN_TASK_PREFIX } },
      assignees: { some: assignment },
      OR: [
        { status: { notIn: ["COMPLETED", "CANCELLED"] } },
        ...(deadlinePassed ? [{ status: "COMPLETED" as const, completedAt: { gt: asOf } }] : []),
      ],
    },
    select: {
      id: true, title: true, dueDate: true, status: true, client: { select: { name: true } },
      assignees: { where: assignment, select: { userId: true } },
    },
    orderBy: [{ dueDate: "asc" }, { title: "asc" }, { id: "asc" }],
  });
  for (const task of rows) {
    if (!task.dueDate) continue;
    const row: WeeklyOverdueTask = {
      id: task.id, title: task.title, dueOn: dateKeyFromDate(task.dueDate), clientName: task.client?.name ?? null,
      completedLate: task.status === "COMPLETED", reason: null,
    };
    for (const { userId } of task.assignees) {
      const tasks = grouped.get(userId) ?? [];
      tasks.push(row);
      grouped.set(userId, tasks);
    }
  }
  return grouped;
}

/** One visible task per member and week, safe when the worker retries. */
export async function createWeeklyCheckinTasks(now = new Date()) {
  if (instanceBrand() !== "hadar") return 0;
  const { week, friday, open } = checkinWeeks(now);
  if (!open) return 0;
  const settings = await checkinSettings();
  if (!settings || week < settings.startedWeek) return 0;
  const { start, nextDay } = weeklyPeriod(week);
  const users = await prisma.user.findMany({ select: { id: true, role: true }, orderBy: { id: "asc" } });
  const owner = users.find(user => user.id === settings.createdById) || users.find(user => user.role === "ADMIN");
  if (!owner) return 0;
  const existing = await prisma.task.findMany({ where: { id: { startsWith: checkinTaskId(week, "") } }, select: { id: true } });
  const alreadyCreated = new Set(existing.map(task => task.id));
  const missing = users.filter(user => !alreadyCreated.has(checkinTaskId(week, user.id)));
  if (!missing.length) return 0;
  return prisma.$transaction(async tx => {
    let generated = 0;
    for (const user of missing) {
      const id = checkinTaskId(week, user.id);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))`;
      const answered = await tx.weeklyReview.findFirst({
        where: { userId: user.id, weekStart: { gte: start, lt: nextDay }, howWasWeek: { not: "" } }, select: { createdAt: true },
      });
      const { count } = await tx.task.createMany({ skipDuplicates: true, data: [{
        id, title: "Responder Minha semana",
        description: "Em Minha semana, confira as tarefas concluídas e transferidas e registre suas dificuldades e sugestões. Prazo: sexta-feira às 17h (horário de Brasília).",
        dueDate: new Date(friday + "T00:00:00Z"), createdById: owner.id,
        status: answered ? "COMPLETED" : "PENDING",
        completedAt: answered?.createdAt ?? null,
      }] });
      if (!count) continue;
      await tx.taskAssignee.createMany({ skipDuplicates: true, data: [{ taskId: id, userId: user.id }] });
      generated++;
    }
    return generated;
  }, { timeout: 15000 });
}
