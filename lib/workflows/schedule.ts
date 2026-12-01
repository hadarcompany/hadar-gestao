import { addDaysToKey } from "@/lib/dates";

export interface Recurrence {
  mode: "weekly" | "monthly" | "afterCompletion";
  days: number[];
  intervalDays: number;
  time: string;
  endDate: string | null;
}
export const ZONE = "America/Sao_Paulo";
export function localDay(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (type: string) => parts.find(p => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
export function atLocal(day: string, time = "09:00") {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)) || new Date(day+"T00:00:00Z").toISOString().slice(0,10) !== day || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error("Data ou horário inválido.");
  // Intl handles the configured zone rather than using the server's timezone.
  const target = new Date(`${day}T${time}:00Z`).getTime();
  let candidate = target;
  for (let i = 0; i < 3; i++) {
    const p = new Intl.DateTimeFormat("sv-SE", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(new Date(candidate));
    candidate += target - new Date(p.replace(" ", "T") + "Z").getTime();
  }
  return new Date(candidate);
}
export function reviewCycle(now = new Date()) {
  let day = localDay(now);
  // Monday, Wednesday and Friday start a new cycle. Weekends retain Friday.
  while (![1, 3, 5].includes(new Date(day + "T12:00:00Z").getUTCDay())) day = addDaysToKey(day, -1);
  return day;
}
export function parseRecurrence(input: unknown): Recurrence | null {
  if (input === null || input === undefined) return null;
  if (typeof input !== "object" || Array.isArray(input)) throw new Error("Repetição inválida.");
  const r = input as Record<string, any>;
  if (!["weekly", "monthly", "afterCompletion"].includes(r.mode)) throw new Error("Selecione a frequência.");
  const days = [...new Set<number>(Array.isArray(r.days) ? r.days : [])].sort((a, b) => a - b);
  if (r.mode !== "afterCompletion" && (!days.length || days.some(d => !Number.isInteger(d) || d < (r.mode === "weekly" ? 0 : 1) || d > (r.mode === "weekly" ? 6 : 31)))) throw new Error("Selecione os dias da repetição.");
  const intervalDays = Number(r.intervalDays ?? 7);
  if (!Number.isInteger(intervalDays) || intervalDays < 1 || intervalDays > 365) throw new Error("Intervalo entre 1 e 365 dias.");
  const time = r.time || "09:00";
  if (typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error("Horário inválido.");
  const endDate = r.endDate || null;
  if (endDate && (typeof endDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || Number.isNaN(Date.parse(endDate)) || new Date(endDate+"T00:00:00Z").toISOString().slice(0,10) !== endDate)) throw new Error("Data final inválida.");
  return { mode: r.mode, days, intervalDays, time, endDate };
}
export function nextOccurrence(rule: Recurrence, after: Date, completedAt?: Date | null): Date | null {
  if (rule.mode === "afterCompletion") {
    if (!completedAt) return null;
    const day = addDaysToKey(localDay(completedAt), rule.intervalDays);
    const result = atLocal(day, rule.time);
    return rule.endDate && day > rule.endDate ? null : result;
  }
  let day = localDay(after);
  for (let i = 0; i < 740; i++, day = addDaysToKey(day, 1)) {
    if (rule.endDate && day > rule.endDate) return null;
    const date = new Date(day + "T12:00:00Z");
    const monthEnd = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    const matches = rule.mode === "weekly" ? rule.days.includes(date.getUTCDay()) : rule.days.some(d => Math.min(d, monthEnd) === date.getUTCDate());
    const candidate = atLocal(day, rule.time);
    if (matches && candidate > after) return candidate;
  }
  return null;
}
