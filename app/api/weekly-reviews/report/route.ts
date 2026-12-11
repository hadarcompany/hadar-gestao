import { addDaysToKey } from "@/lib/dates";
import { instanceBrand } from "@/lib/instance-brand";
import { prisma } from "@/lib/prisma";
import { socialAuth } from "@/lib/social/core";
import { checkinWeeks, validCheckinWeek, weeklyPeriod } from "@/lib/weekly-checkin";
import { weeklyActivity } from "@/lib/weekly-checkin-server";

export async function GET(request: Request) {
  if (instanceBrand() !== "hadar") return new Response(null, { status: 404 });
  const access = await socialAuth(request, "/api/weekly-reviews/report");
  if (access.response) return access.response;
  const current = checkinWeeks().week;
  const selected = new URL(request.url).searchParams.get("week");
  const week = selected ? validCheckinWeek(selected) : addDaysToKey(current, -7);
  if (!week || week > current) return Response.json({ error: "Semana inválida." }, { status: 400 });
  const { start, nextDay, activity } = weeklyPeriod(week);
  const [users, reviews, actions] = await Promise.all([
    prisma.user.findMany({ where: { createdAt: { lt: activity.lt } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.weeklyReview.findMany({ where: { weekStart: { gte: start, lt: nextDay } }, orderBy: { updatedAt: "asc" },
      select: { userId: true, howWasWeek: true, difficulties: true, improvements: true, updatedAt: true } }),
    weeklyActivity(week),
  ]);
  const answers = new Map(reviews.map(review => [review.userId, review]));
  const completed = new Map<string, { id: string; title: string }[]>();
  const transfers = new Map<string, typeof actions.transfers>();
  actions.completed.forEach(task => task.assignees.forEach(({ userId }) => {
    const items = completed.get(userId) ?? [];
    items.push({ id: task.id, title: task.title });
    completed.set(userId, items);
  }));
  actions.transfers.forEach(action => {
    const items = transfers.get(action.performedById) ?? [];
    items.push(action);
    transfers.set(action.performedById, items);
  });
  return Response.json({ week, current, end: addDaysToKey(week, 6), people: users.map(user => ({
    ...user, review: answers.get(user.id) ?? null, completed: completed.get(user.id) ?? [], transfers: transfers.get(user.id) ?? [],
  })) });
}
