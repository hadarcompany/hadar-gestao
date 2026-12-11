import { addDaysToKey, getMondayOfWeek, toDateKey } from "./dates";

const zone = "America/Sao_Paulo";
const dayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
const hourFormatter = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" });
export const WEEKLY_CHECKIN_SETTING = "weekly-checkin";
export const CHECKIN_TASK_PREFIX = "weekly-review:";

export function checkinWeeks(now = new Date()) {
  const parts = Object.fromEntries(dayFormatter.formatToParts(now).map(({ type, value }) => [type, value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  const week = getMondayOfWeek(today);
  const friday = addDaysToKey(week, 4);
  const open = today >= friday;
  const due = today > friday || (today === friday && Number(hourFormatter.format(now)) >= 17);
  return { today, week, friday, open, due, lastDue: due ? week : addDaysToKey(week, -7) };
}

export function weeklyPeriod(week: string) {
  return {
    start: new Date(week + "T00:00:00Z"),
    nextDay: new Date(addDaysToKey(week, 1) + "T00:00:00Z"),
    activity: {
      gte: new Date(week + "T00:00:00-03:00"),
      lt: new Date(addDaysToKey(week, 7) + "T00:00:00-03:00"),
    },
  };
}

export const checkinTaskId = (week: string, userId: string) => `${CHECKIN_TASK_PREFIX}${week}:${userId}`;

export function validCheckinWeek(value: unknown) {
  if (typeof value !== "string") return null;
  const key = toDateKey(value);
  return key && toDateKey(new Date(key + "T00:00:00Z")) === key && getMondayOfWeek(key) === key ? key : null;
}
