import { addDaysToKey } from "@/lib/dates";
import { instanceBrand } from "@/lib/instance-brand";
import { prisma } from "@/lib/prisma";
import { socialAuth } from "@/lib/social/core";
import { checkinWeeks, WEEKLY_CHECKIN_SETTING } from "@/lib/weekly-checkin";
import { checkinSettings, createWeeklyCheckinTasks } from "@/lib/weekly-checkin-server";

const route = "/api/weekly-reviews/locking";

export async function GET(request: Request) {
  if (instanceBrand() !== "hadar") return new Response(null, { status: 404 });
  const access = await socialAuth(request, route);
  if (access.response) return access.response;
  return Response.json({ settings: await checkinSettings() ?? null });
}

export async function PATCH(request: Request) {
  if (instanceBrand() !== "hadar") return new Response(null, { status: 404 });
  const access = await socialAuth(request, route);
  if (access.response) return access.response;
  const body = await request.json().catch(() => null);
  if (typeof body?.enabled !== "boolean") return Response.json({ error: "Configuração inválida." }, { status: 400 });
  const previous = await checkinSettings();
  const { week, due } = checkinWeeks();
  const settings = {
    startedWeek: previous?.startedWeek || week,
    createdById: previous?.createdById || access.auth!.id,
    enabledSince: body.enabled ? previous?.enabledSince || (due ? addDaysToKey(week, 7) : week) : null,
  };
  await prisma.workflowSetting.upsert({
    where: { key: WEEKLY_CHECKIN_SETTING },
    create: { key: WEEKLY_CHECKIN_SETTING, value: settings }, update: { value: settings },
  });
  try { await createWeeklyCheckinTasks(); }
  catch { console.error("WEEKLY_CHECKIN_TASK_SYNC_FAILED"); }
  return Response.json({ settings });
}
