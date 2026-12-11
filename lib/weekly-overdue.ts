import { addDaysToKey, dateKeyToUTCDate } from "./dates";
import { checkinWeeks } from "./weekly-checkin";

export type WeeklyOverdueTask = {
  id: string;
  title: string;
  clientName: string | null;
  dueOn: string;
  completedLate: boolean;
  reason: string | null;
};

export const MAX_OVERDUE_REASON_LENGTH = 1000;

export function weeklyOverdueCutoff(week: string, now = new Date()) {
  const { today } = checkinWeeks(now);
  const friday = addDaysToKey(week, 4);
  const deadline = new Date(friday + "T17:00:00-03:00");
  return {
    // Friday's deliveries are part of a review that can be sent any time that day.
    dueBefore: dateKeyToUTCDate(today < friday ? today : addDaysToKey(friday, 1)),
    asOf: now < deadline ? now : deadline,
    deadlinePassed: now >= deadline,
  };
}

export function savedOverdueTasks(value: unknown): WeeklyOverdueTask[] | null {
  return Array.isArray(value) ? value as WeeklyOverdueTask[] : null;
}

export function mergeOverdueTasks(saved: WeeklyOverdueTask[] | null, live: WeeklyOverdueTask[]) {
  const tasks = new Map((saved || []).map(task => [task.id, task]));
  for (const task of live) if (!tasks.has(task.id)) tasks.set(task.id, task);
  return [...tasks.values()].sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.title.localeCompare(b.title));
}

/** The server stores reasons only for task IDs it independently selected. */
export function applyOverdueReasons(tasks: WeeklyOverdueTask[], input: unknown) {
  const reasons = input && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : {};
  const invalid: string[] = [];
  const rows = tasks.map(task => {
    const value = Object.hasOwn(reasons, task.id) ? reasons[task.id] : task.reason;
    const reason = typeof value === "string" ? value.trim() : "";
    if (!reason || reason.length > MAX_OVERDUE_REASON_LENGTH) {
      invalid.push(task.id);
      return { ...task, reason: task.reason || null };
    }
    return { ...task, reason };
  });
  return { invalid, rows };
}
