import { addCalendarMonths, calendarDate } from "./card-invoices";
import { addDaysToKey, getTodayKey, toDateKey } from "./dates";
import { sumMoney } from "./finance-money";

export const SERVICE_CATEGORIES = ["Tráfego pago", "Social media", "Totem", "Outros"];
export type ServiceContract = {
  id: string; type: string; name: string | null; category?: string | null;
  fixedTerm?: boolean;
  clientId: string; client: { id: string; name: string };
  monthlyValue: number | null; contractMonths: number | null;
  startDate: string | Date | null; nextRenewal: string | Date | null;
  status: string; metaAds: boolean; googleAds: boolean;
};
type ServiceSchedule = Pick<ServiceContract, "fixedTerm" | "startDate" | "contractMonths" | "nextRenewal">;

export function serviceCategoryInput(value: unknown): string | null {
  if (value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > 80) throw new Error("Informe uma categoria de até 80 caracteres.");
  return value.trim().replace(/\s+/g, " ") || null;
}

export function contractMonthsInput(value: unknown): number | null {
  if (value === null || value === "" || value === undefined) return null;
  const months = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof months !== "number" || !Number.isInteger(months) || months < 1 || months > 1200) throw new Error("Informe de 1 a 1200 meses.");
  return months;
}

export function contractRenewal(start: string | Date | null, months: number | null): Date | null {
  return start && months ? new Date(`${addCalendarMonths(start, months)}T00:00:00.000Z`) : null;
}

export function serviceCategory(service: Pick<ServiceContract, "category" | "name" | "metaAds" | "googleAds">): string {
  if (service.category?.trim()) return service.category.trim();
  const name = (service.name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/totem/.test(name)) return "Totem";
  if (/social|redes sociais/.test(name)) return "Social media";
  if (/trafego|ads/.test(name) || service.metaAds || service.googleAds) return "Tráfego pago";
  return "Outros";
}

export function contractEndExclusive(service: ServiceSchedule): string | null {
  if (!service.fixedTerm) return null;
  // Calcular a partir da duração evita datas antigas com overflow (31/jan + 1 mês).
  if (service.startDate && service.contractMonths) return toDateKey(contractRenewal(service.startDate, service.contractMonths));
  return toDateKey(service.nextRenewal);
}

export function contractLastDay(service: ServiceSchedule): string | null {
  const end = contractEndExclusive(service);
  return end ? addDaysToKey(end, -1) : null;
}

export function contractState(service: ServiceContract, today = getTodayKey()): string {
  if (service.status !== "IN_PROGRESS") return service.status;
  if (toDateKey(service.startDate) && toDateKey(service.startDate)! > today) return "SCHEDULED";
  if (contractEndExclusive(service) && contractEndExclusive(service)! <= today) return "EXPIRED";
  return "IN_PROGRESS";
}

/** Full monthly fee for each contract month anchored to its start; no invented daily proration. */
export function contractInMonth(service: ServiceSchedule & Pick<ServiceContract, "type" | "status">, month: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error("Selecione um mês válido.");
  calendarDate(`${month}-01`);
  if (service.type !== "RECURRING" || service.status !== "IN_PROGRESS") return false;
  const start = toDateKey(service.startDate);
  if (service.fixedTerm && start && service.contractMonths) {
    const monthIndex = (value: string) => Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7));
    const offset = monthIndex(month) - monthIndex(start);
    return offset >= 0 && offset < service.contractMonths;
  }
  const end = contractEndExclusive(service);
  const monthEnd = addCalendarMonths(`${month}-01`, 1);
  return (!start || start < monthEnd) && (!end || end > `${month}-01`);
}

export function servicePortfolio<T extends ServiceContract>(services: readonly T[], month: string) {
  const unique = [...new Map(services.filter(s => s.type === "RECURRING").map(s => [s.id, s])).values()];
  const groups = new Map<string, { category: string; contracts: T[]; active: T[]; monthly: number; clients: number }>();
  for (const service of unique) {
    const category = serviceCategory(service);
    const key = category.toLocaleLowerCase("pt-BR");
    const group = groups.get(key) || { category, contracts: [], active: [], monthly: 0, clients: 0 };
    group.contracts.push(service);
    if (contractInMonth(service, month)) group.active.push(service);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    group.monthly = sumMoney(group.active.map(s => s.monthlyValue || 0));
    group.clients = new Set(group.active.map(s => s.clientId)).size;
  }
  return [...groups.values()].sort((a, b) => a.category.localeCompare(b.category, "pt-BR"));
}
