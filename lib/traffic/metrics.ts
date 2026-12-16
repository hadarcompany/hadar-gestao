import { addDaysToKey, getMondayOfWeek } from "../dates";

/** Hadar-only paid traffic follow-up: per-client metric tables filled every Tuesday and Friday. */

export type MetricUnit = "number" | "currency" | "percent" | "decimal";
export type MetricDirection = "higher" | "lower";

export interface CatalogMetric {
  kind: string;
  label: string;
  unit: MetricUnit;
  direction: MetricDirection;
  hint?: string;
  /** Calculated automatically from other metrics when left blank. */
  derived?: boolean;
}

export const METRIC_CATALOG: CatalogMetric[] = [
  { kind: "spend", label: "Valor investido", unit: "currency", direction: "higher", hint: "Valor usado no período (Gerenciador de Anúncios)." },
  { kind: "impressions", label: "Impressões", unit: "number", direction: "higher" },
  { kind: "reach", label: "Alcance", unit: "number", direction: "higher" },
  { kind: "frequency", label: "Frequência", unit: "decimal", direction: "lower", derived: true, hint: "Impressões ÷ alcance." },
  { kind: "clicks", label: "Cliques no link", unit: "number", direction: "higher" },
  { kind: "ctr", label: "CTR (link)", unit: "percent", direction: "higher", derived: true, hint: "Cliques ÷ impressões." },
  { kind: "cpc", label: "CPC (link)", unit: "currency", direction: "lower", derived: true, hint: "Investido ÷ cliques." },
  { kind: "cpm", label: "CPM", unit: "currency", direction: "lower", derived: true, hint: "Custo por mil impressões." },
  { kind: "conversations", label: "Conversas iniciadas (WhatsApp)", unit: "number", direction: "higher" },
  { kind: "costPerConversation", label: "Custo por conversa", unit: "currency", direction: "lower", derived: true },
  { kind: "leads", label: "Leads / cadastros", unit: "number", direction: "higher" },
  { kind: "costPerLead", label: "Custo por lead", unit: "currency", direction: "lower", derived: true },
  { kind: "conversionRate", label: "Taxa de conversão do clique", unit: "percent", direction: "higher", derived: true, hint: "Conversas ou leads ÷ cliques." },
  { kind: "sales", label: "Vendas (relatório do cliente)", unit: "number", direction: "higher", hint: "Preencha só quando o cliente enviar o relatório." },
  { kind: "closingRate", label: "Taxa de fechamento", unit: "percent", direction: "higher", derived: true, hint: "Vendas ÷ conversas ou leads." },
  { kind: "revenue", label: "Faturamento informado", unit: "currency", direction: "higher" },
  { kind: "roas", label: "ROAS", unit: "decimal", direction: "higher", derived: true, hint: "Faturamento ÷ investido." },
];

export const CATALOG_BY_KIND = new Map(METRIC_CATALOG.map(metric => [metric.kind, metric]));

export const OBJECTIVES = [
  { value: "whatsapp", label: "Mensagens no WhatsApp" },
  { value: "formulario", label: "Formulário de cadastro (Meta)" },
  { value: "site", label: "Site / landing page" },
  { value: "direct", label: "Mensagens no Instagram Direct" },
  { value: "ligacao", label: "Ligações" },
  { value: "reconhecimento", label: "Alcance / reconhecimento" },
  { value: "outro", label: "Outro" },
] as const;

export const TRAFFIC_STATUSES = [
  { value: "ativo", label: "Ativo" },
  { value: "inativo", label: "Inativo" },
] as const;

export const INACTIVE_REASONS = [
  { value: "nao_contratado", label: "Serviço não contratado" },
  { value: "sem_saldo", label: "Sem saldo na conta de anúncios" },
  { value: "falha_pagamento", label: "Falha no pagamento dos anúncios" },
  { value: "pausado_cliente", label: "Pausado a pedido do cliente" },
  { value: "aguardando_material", label: "Aguardando material / criativos" },
  { value: "outro", label: "Outro motivo" },
] as const;

/** Reasons that must remind the client to renew the ad account payment. */
export const RENEWAL_REASONS = new Set(["sem_saldo", "falha_pagamento"]);

/** Suggested starting tables; each client's table remains fully editable. */
export const OBJECTIVE_PRESETS: Record<string, string[]> = {
  whatsapp: ["spend", "impressions", "reach", "clicks", "ctr", "cpc", "cpm", "conversations", "costPerConversation", "conversionRate"],
  direct: ["spend", "impressions", "reach", "clicks", "ctr", "cpc", "cpm", "conversations", "costPerConversation", "conversionRate"],
  formulario: ["spend", "impressions", "reach", "clicks", "ctr", "cpc", "cpm", "leads", "costPerLead", "conversionRate"],
  site: ["spend", "impressions", "reach", "clicks", "ctr", "cpc", "cpm", "leads", "costPerLead", "conversionRate"],
  ligacao: ["spend", "impressions", "reach", "clicks", "ctr", "cpc", "cpm", "leads", "costPerLead"],
  reconhecimento: ["spend", "impressions", "reach", "frequency", "cpm", "ctr"],
  outro: ["spend", "impressions", "reach", "clicks", "ctr", "cpc", "cpm"],
};

export interface MetricDefinition {
  /** Catalog metrics use their kind as id; custom metrics use `custom_…`. */
  id: string;
  kind: string;
  label: string;
  unit: MetricUnit;
  direction: MetricDirection;
  target: number | null;
}

export interface TrafficProfileInput {
  status: string;
  inactiveReason: string;
  inactiveNote: string;
  objective: string;
  hasConversionReport: boolean;
  ownerId: string | null;
  notes: string;
  metrics: MetricDefinition[];
}

export const EMPTY_PROFILE: TrafficProfileInput = {
  status: "", inactiveReason: "", inactiveNote: "", objective: "", hasConversionReport: false, ownerId: null, notes: "", metrics: [],
};

const UNITS = new Set<MetricUnit>(["number", "currency", "percent", "decimal"]);
const MAX_METRICS = 30;
const MAX_VALUE = 1e12;

export function presetMetrics(objective: string, withSales = false): MetricDefinition[] {
  const kinds = [...(OBJECTIVE_PRESETS[objective] || OBJECTIVE_PRESETS.outro), ...(withSales ? ["sales", "closingRate", "revenue", "roas"] : [])];
  return kinds.map(kind => catalogDefinition(kind));
}

export function catalogDefinition(kind: string): MetricDefinition {
  const metric = CATALOG_BY_KIND.get(kind);
  if (!metric) throw new Error("Métrica desconhecida.");
  return { id: kind, kind, label: metric.label, unit: metric.unit, direction: metric.direction, target: null };
}

function cleanText(value: unknown, max: number): string {
  if (value == null) return "";
  if (typeof value !== "string" || value.length > max) throw new Error("Revise os campos informados.");
  return value.trim();
}

/** Validates the per-client table without trusting labels, units or ids sent by the browser. */
export function normalizeMetrics(value: unknown): MetricDefinition[] {
  if (!Array.isArray(value)) throw new Error("Tabela de métricas inválida.");
  if (value.length > MAX_METRICS) throw new Error(`Use no máximo ${MAX_METRICS} métricas por cliente.`);
  const seen = new Set<string>();
  return value.map(item => {
    if (!item || typeof item !== "object") throw new Error("Tabela de métricas inválida.");
    const raw = item as Record<string, unknown>;
    const kind = cleanText(raw.kind, 40);
    const label = cleanText(raw.label, 80);
    const targetRaw = raw.target;
    const target = targetRaw === null || targetRaw === undefined || targetRaw === "" ? null : Number(targetRaw);
    if (target !== null && (!Number.isFinite(target) || target < 0 || target > MAX_VALUE)) throw new Error(`Meta inválida em “${label || kind}”.`);
    let definition: MetricDefinition;
    if (kind === "custom") {
      const id = cleanText(raw.id, 40);
      if (!/^custom_[a-z0-9]{4,24}$/.test(id)) throw new Error("Identificador de métrica inválido.");
      if (!label) throw new Error("Dê um nome para cada métrica personalizada.");
      const unit = raw.unit as MetricUnit;
      if (!UNITS.has(unit)) throw new Error(`Escolha o formato de “${label}”.`);
      const direction: MetricDirection = raw.direction === "lower" ? "lower" : "higher";
      definition = { id, kind, label, unit, direction, target };
    } else {
      const base = catalogDefinition(kind);
      definition = { ...base, label: label || base.label, target };
    }
    if (seen.has(definition.id)) throw new Error(`A métrica “${definition.label}” aparece duas vezes.`);
    seen.add(definition.id);
    return definition;
  });
}

export function normalizeProfile(value: unknown, validUserIds?: Set<string>): TrafficProfileInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Revise os campos informados.");
  const raw = value as Record<string, unknown>;
  const status = cleanText(raw.status, 20);
  if (status && !TRAFFIC_STATUSES.some(item => item.value === status)) throw new Error("Status de tráfego inválido.");
  const inactiveReason = status === "inativo" ? cleanText(raw.inactiveReason, 40) : "";
  if (status === "inativo" && !INACTIVE_REASONS.some(item => item.value === inactiveReason)) throw new Error("Informe o motivo do tráfego inativo.");
  const objective = cleanText(raw.objective, 30);
  if (objective && !OBJECTIVES.some(item => item.value === objective)) throw new Error("Objetivo de campanha inválido.");
  const ownerId = raw.ownerId ? cleanText(raw.ownerId, 100) : null;
  if (ownerId && validUserIds && !validUserIds.has(ownerId)) throw new Error("Responsável não encontrado.");
  if (raw.hasConversionReport !== undefined && typeof raw.hasConversionReport !== "boolean") throw new Error("Revise os campos informados.");
  return {
    status, inactiveReason, objective, ownerId,
    inactiveNote: status === "inativo" ? cleanText(raw.inactiveNote, 500) : "",
    hasConversionReport: raw.hasConversionReport === true,
    notes: cleanText(raw.notes, 4000),
    metrics: normalizeMetrics(raw.metrics ?? []),
  };
}

export function readMetrics(value: unknown): MetricDefinition[] {
  try { return normalizeMetrics(value ?? []); } catch { return []; }
}

export type EntryValues = Record<string, number>;

/** Keeps only numbers for metrics in the client's table; blanks are omitted. */
export function normalizeEntryValues(value: unknown, metrics: MetricDefinition[]): EntryValues {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Valores inválidos.");
  const raw = value as Record<string, unknown>, result: EntryValues = {};
  for (const metric of metrics) {
    const input = raw[metric.id];
    if (input === undefined || input === null || input === "") continue;
    const number = typeof input === "number" ? input : Number(String(input).replace(",", "."));
    if (!Number.isFinite(number) || number < 0 || number > MAX_VALUE) throw new Error(`Valor inválido em “${metric.label}”.`);
    result[metric.id] = Math.round(number * 10000) / 10000;
  }
  return result;
}

/** Accepts "1.234,56", "1234,56", "1234.56" or "R$ 12,50" as copied from the Ads Manager. Blank → null, invalid → NaN. */
export function parseLocaleNumber(input: string): number | null {
  const value = input.trim().replace(/[R$\s%]/g, "");
  if (!value) return null;
  const normalized = value.includes(",") ? value.replace(/\./g, "").replace(",", ".")
    : /^\d{1,3}(\.\d{3})+$/.test(value) ? value.replace(/\./g, "") : value; // "12.345" = doze mil
  const number = Number(normalized);
  return Number.isFinite(number) ? number : NaN;
}

export function readEntryValues(value: unknown): EntryValues {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).filter(([, number]) => typeof number === "number" && Number.isFinite(number))) as EntryValues;
}

// ── Tuesday / Friday schedule ───────────────────────────────────────────────

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
export const weekday = (dateKey: string) => new Date(dateKey + "T12:00:00Z").getUTCDay();
const realDate = (dateKey: string) => { const date = new Date(dateKey + "T12:00:00Z"); return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === dateKey; };
export const isSlotDate = (dateKey: string) => DATE_KEY.test(dateKey) && realDate(dateKey) && [2, 5].includes(weekday(dateKey));
export const slotLabel = (dateKey: string) => `${weekday(dateKey) === 2 ? "Terça" : "Sexta"} ${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}`;

/** Tuesday and Friday of the week that contains `dateKey`. */
export function weekSlots(dateKey: string): [string, string] {
  const monday = getMondayOfWeek(dateKey);
  return [addDaysToKey(monday, 1), addDaysToKey(monday, 4)];
}

/** The latest checkpoint on or before `today` (the one to fill now). */
export function currentSlot(today: string): string {
  const [tuesday, friday] = weekSlots(today);
  if (today >= friday) return friday;
  if (today >= tuesday) return tuesday;
  return addDaysToKey(tuesday, -4); // Friday of the previous week
}

/** Checkpoints from the last two weeks that should already be filled. */
export function requiredSlots(today: string, activeSince: string | null): string[] {
  const [tuesday, friday] = weekSlots(today);
  const slots = [addDaysToKey(tuesday, -7), addDaysToKey(friday, -7), tuesday, friday]
    .filter(slot => slot <= today && (!activeSince || slot >= activeSince));
  return slots;
}

export function pendingSlots(today: string, activeSince: string | null, filled: Iterable<string>): string[] {
  const done = new Set(filled);
  return requiredSlots(today, activeSince).filter(slot => !done.has(slot));
}

/** Bell notifications about traffic open the client-care screen of that client. */
export function trafficNotificationHref(dedupeKey?: string | null): string | null {
  const match = /^traffic-(?:slot|renewal):([a-zA-Z0-9_-]+):/.exec(dedupeKey || "");
  return match ? `/clientes?view=traffic&client=${encodeURIComponent(match[1])}` : null;
}

/** Only active accounts are charged for the Tuesday/Friday follow-up. */
export const tracksMetrics = (status: string) => status === "ativo";
