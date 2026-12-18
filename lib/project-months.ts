import { toDateKey } from "./dates";

export function projectMonth(value: string | Date | null | undefined): string {
  return toDateKey(value)?.slice(0, 7) || "";
}

export function validProjectMonth(value: string): boolean {
  return /^(?:19\d{2}|[2-9]\d{3})-(0[1-9]|1[0-2])$/.test(value) && value < "9999-01";
}

export function projectMonthLabel(month: string): string {
  if (!month) return "Sem data";
  const label = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
  return label.charAt(0).toLocaleUpperCase("pt-BR") + label.slice(1);
}

/** Keep the existing order inside each month; undated records come last. */
export function groupProjectMonths<T>(items: readonly T[], date: (item: T) => string | Date | null | undefined) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const month = projectMonth(date(item));
    const group = groups.get(month);
    if (group) group.push(item);
    else groups.set(month, [item]);
  }
  return [...groups.entries()].sort(([a], [b]) => (a || "99999").localeCompare(b || "99999"));
}

export function projectMonthOffset(source: string, target: string): number {
  if (!validProjectMonth(source) || !validProjectMonth(target)) throw new Error("Selecione um mês válido.");
  const index = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));
  return index(target) - index(source);
}
