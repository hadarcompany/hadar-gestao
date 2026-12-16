import { addDaysToKey, getMondayOfWeek } from "../dates";

/**
 * Hadar-only paid traffic follow-up. Each client has one or more campaigns (VIP group,
 * awareness, sales…), each with its own objective and metric table, filled every
 * Tuesday and Friday.
 */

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
  { kind: "spend", label: "Valor investido", unit: "currency", direction: "higher", hint: "Valor usado no período." },
  { kind: "impressions", label: "Impressões", unit: "number", direction: "higher" },
  { kind: "reach", label: "Alcance", unit: "number", direction: "higher" },
  { kind: "frequency", label: "Frequência", unit: "decimal", direction: "lower", derived: true, hint: "Impressões ÷ alcance." },
  { kind: "clicks", label: "Cliques no link", unit: "number", direction: "higher" },
  { kind: "ctr", label: "CTR", unit: "percent", direction: "higher", derived: true, hint: "Cliques ÷ impressões." },
  { kind: "cpc", label: "CPC", unit: "currency", direction: "lower", derived: true, hint: "Investido ÷ cliques." },
  { kind: "cpm", label: "CPM", unit: "currency", direction: "lower", derived: true, hint: "Custo por mil impressões." },
  { kind: "conversations", label: "Conversas iniciadas", unit: "number", direction: "higher" },
  { kind: "costPerConversation", label: "Custo por conversa", unit: "currency", direction: "lower", derived: true },
  { kind: "joins", label: "Entradas no grupo", unit: "number", direction: "higher" },
  { kind: "costPerJoin", label: "Custo por entrada", unit: "currency", direction: "lower", derived: true },
  { kind: "leads", label: "Leads", unit: "number", direction: "higher" },
  { kind: "costPerLead", label: "Custo por lead", unit: "currency", direction: "lower", derived: true },
  { kind: "conversionRate", label: "Conversão do clique", unit: "percent", direction: "higher", derived: true, hint: "Resultados ÷ cliques." },
  { kind: "sales", label: "Quantidade de vendas", unit: "number", direction: "higher", hint: "Do pixel ou do relatório do cliente." },
  { kind: "costPerSale", label: "Custo por venda", unit: "currency", direction: "lower", derived: true },
  { kind: "closingRate", label: "Taxa de fechamento", unit: "percent", direction: "higher", derived: true, hint: "Vendas ÷ conversas ou leads." },
  { kind: "revenue", label: "Valor em vendas", unit: "currency", direction: "higher" },
  { kind: "roas", label: "ROAS", unit: "decimal", direction: "higher", derived: true, hint: "Valor em vendas ÷ investido." },
];

export const CATALOG_BY_KIND = new Map(METRIC_CATALOG.map(metric => [metric.kind, metric]));

export const OBJECTIVES = [
  { value: "whatsapp", label: "WhatsApp" },
  { value: "grupo_vip", label: "Grupo VIP" },
  { value: "vendas", label: "Vendas" },
  { value: "formulario", label: "Cadastros" },
  { value: "site", label: "Site" },
  { value: "direct", label: "Direct" },
  { value: "reconhecimento", label: "Reconhecimento" },
  { value: "ligacao", label: "Ligações" },
  { value: "outro", label: "Outro" },
] as const;
export const objectiveLabel = (value: string) => OBJECTIVES.find(item => item.value === value)?.label || "Outro";

/** The metric that counts as "result" for each objective. */
export const RESULT_KIND: Record<string, string | undefined> = {
  whatsapp: "conversations", direct: "conversations", grupo_vip: "joins", vendas: "sales",
  formulario: "leads", site: "leads", ligacao: "leads",
};
export const COST_KIND: Record<string, string> = { conversations: "costPerConversation", joins: "costPerJoin", leads: "costPerLead", sales: "costPerSale" };

export const TRAFFIC_STATUSES = [
  { value: "ativo", label: "Ativo" },
  { value: "inativo", label: "Inativo" },
] as const;

export const INACTIVE_REASONS = [
  { value: "nao_contratado", label: "Serviço não contratado" },
  { value: "sem_saldo", label: "Sem saldo" },
  { value: "falha_pagamento", label: "Falha no pagamento" },
  { value: "pausado_cliente", label: "Pausado pelo cliente" },
  { value: "aguardando_material", label: "Aguardando material" },
  { value: "outro", label: "Outro motivo" },
] as const;

/** Reasons that must remind the client to renew the ad account payment. */
export const RENEWAL_REASONS = new Set(["sem_saldo", "falha_pagamento"]);

/** Suggested starting tables; each campaign's table remains fully editable. */
export const OBJECTIVE_PRESETS: Record<string, string[]> = {
  whatsapp: ["spend", "impressions", "clicks", "ctr", "cpc", "cpm", "conversations", "costPerConversation", "conversionRate"],
  direct: ["spend", "impressions", "clicks", "ctr", "cpc", "cpm", "conversations", "costPerConversation", "conversionRate"],
  grupo_vip: ["spend", "impressions", "clicks", "ctr", "cpc", "cpm", "joins", "costPerJoin", "conversionRate"],
  vendas: ["spend", "impressions", "clicks", "ctr", "cpc", "cpm", "sales", "costPerSale", "conversionRate", "revenue", "roas"],
  formulario: ["spend", "impressions", "clicks", "ctr", "cpc", "cpm", "leads", "costPerLead", "conversionRate"],
  site: ["spend", "impressions", "clicks", "ctr", "cpc", "cpm", "leads", "costPerLead", "conversionRate"],
  ligacao: ["spend", "impressions", "clicks", "ctr", "cpc", "cpm", "leads", "costPerLead"],
  reconhecimento: ["spend", "impressions", "reach", "frequency", "cpm", "ctr"],
  outro: ["spend", "impressions", "clicks", "ctr", "cpc", "cpm"],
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

export interface Campaign {
  /** `main` for data created before campaigns existed; new ones use `camp_…`. */
  id: string;
  name: string;
  objective: string;
  active: boolean;
  metrics: MetricDefinition[];
}

export interface TrafficProfileInput {
  status: string;
  inactiveReason: string;
  inactiveNote: string;
  hasConversionReport: boolean;
  ownerId: string | null;
  notes: string;
  campaigns: Campaign[];
}

export const EMPTY_PROFILE: TrafficProfileInput = {
  status: "", inactiveReason: "", inactiveNote: "", hasConversionReport: false, ownerId: null, notes: "", campaigns: [],
};

const UNITS = new Set<MetricUnit>(["number", "currency", "percent", "decimal"]);
const MAX_METRICS = 30, MAX_CAMPAIGNS = 12, MAX_VALUE = 1e12;
export const LEGACY_CAMPAIGN = "main";

export function presetMetrics(objective: string, withSales = false): MetricDefinition[] {
  const base = OBJECTIVE_PRESETS[objective] || OBJECTIVE_PRESETS.outro;
  const extra = withSales && objective !== "vendas" && objective !== "reconhecimento" ? ["sales", "closingRate", "revenue", "roas"] : [];
  return [...base, ...extra.filter(kind => !base.includes(kind))].map(kind => catalogDefinition(kind));
}

/** Metrics tied to a specific objective's result; swapped when the objective changes. */
const RESULT_FAMILY = new Set(["conversations", "costPerConversation", "joins", "costPerJoin", "leads", "costPerLead", "sales", "costPerSale", "closingRate", "revenue", "roas", "conversionRate"]);

/**
 * Adapts an existing table to a new objective: drops result metrics that belong
 * to another objective, adds the new objective's ones, keeps everything else
 * (reach metrics, custom metrics and targets) in place.
 */
export function retargetMetrics(metrics: MetricDefinition[], objective: string, withSales = false): MetricDefinition[] {
  const wanted = presetMetrics(objective, withSales);
  const wantedKinds = new Set(wanted.map(metric => metric.kind));
  const kept = metrics.filter(metric => metric.id.startsWith("custom_") || !RESULT_FAMILY.has(metric.kind) || wantedKinds.has(metric.kind));
  const have = new Set(kept.map(metric => metric.kind));
  const missing = wanted.filter(metric => !have.has(metric.kind) && RESULT_FAMILY.has(metric.kind));
  return [...kept, ...missing].slice(0, MAX_METRICS);
}

/** True when the table lacks the objective's main result metric (e.g. "Vendas" without sales). */
export function metricsMismatch(metrics: MetricDefinition[], objective: string): boolean {
  const result = RESULT_KIND[objective];
  if (!result) return false;
  const otherResults = ["conversations", "joins", "leads", "sales"].filter(kind => kind !== result && kind !== "sales");
  return !metrics.some(metric => metric.kind === result) || metrics.some(metric => otherResults.includes(metric.kind));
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

/** Validates a metric table without trusting labels, units or ids sent by the browser. */
export function normalizeMetrics(value: unknown): MetricDefinition[] {
  if (!Array.isArray(value)) throw new Error("Tabela de métricas inválida.");
  if (value.length > MAX_METRICS) throw new Error(`Use no máximo ${MAX_METRICS} métricas por campanha.`);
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
      definition = { id, kind, label, unit, direction: raw.direction === "lower" ? "lower" : "higher", target };
    } else {
      const base = catalogDefinition(kind);
      definition = { ...base, label: label || base.label, target };
    }
    if (seen.has(definition.id)) throw new Error(`A métrica “${definition.label}” aparece duas vezes.`);
    seen.add(definition.id);
    return definition;
  });
}

export function normalizeCampaigns(value: unknown): Campaign[] {
  if (!Array.isArray(value)) throw new Error("Campanhas inválidas.");
  if (value.length > MAX_CAMPAIGNS) throw new Error(`Use no máximo ${MAX_CAMPAIGNS} campanhas por cliente.`);
  const seen = new Set<string>();
  return value.map(item => {
    if (!item || typeof item !== "object") throw new Error("Campanhas inválidas.");
    const raw = item as Record<string, unknown>;
    const id = cleanText(raw.id, 40);
    if (id !== LEGACY_CAMPAIGN && !/^camp_[a-z0-9]{4,24}$/.test(id)) throw new Error("Identificador de campanha inválido.");
    if (seen.has(id)) throw new Error("Campanha repetida.");
    seen.add(id);
    const name = cleanText(raw.name, 60);
    if (!name) throw new Error("Dê um nome para cada campanha.");
    const objective = cleanText(raw.objective, 30);
    if (!OBJECTIVES.some(item => item.value === objective)) throw new Error(`Escolha o objetivo de “${name}”.`);
    return { id, name, objective, active: raw.active !== false, metrics: normalizeMetrics(raw.metrics ?? []) };
  });
}

export function normalizeProfile(value: unknown, validUserIds?: Set<string>): TrafficProfileInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Revise os campos informados.");
  const raw = value as Record<string, unknown>;
  const status = cleanText(raw.status, 20);
  if (status && !TRAFFIC_STATUSES.some(item => item.value === status)) throw new Error("Status de tráfego inválido.");
  const inactiveReason = status === "inativo" ? cleanText(raw.inactiveReason, 40) : "";
  if (status === "inativo" && !INACTIVE_REASONS.some(item => item.value === inactiveReason)) throw new Error("Informe o motivo do tráfego inativo.");
  const ownerId = raw.ownerId ? cleanText(raw.ownerId, 100) : null;
  if (ownerId && validUserIds && !validUserIds.has(ownerId)) throw new Error("Responsável não encontrado.");
  if (raw.hasConversionReport !== undefined && typeof raw.hasConversionReport !== "boolean") throw new Error("Revise os campos informados.");
  return {
    status, inactiveReason, ownerId,
    inactiveNote: status === "inativo" ? cleanText(raw.inactiveNote, 500) : "",
    hasConversionReport: raw.hasConversionReport === true,
    notes: cleanText(raw.notes, 4000),
    campaigns: normalizeCampaigns(raw.campaigns ?? []),
  };
}

/** Reads stored campaigns; a flat metric table from the first version becomes one campaign. */
export function readCampaigns(stored: unknown, legacyObjective = ""): Campaign[] {
  if (!Array.isArray(stored) || !stored.length) return [];
  try {
    if (stored.every(item => item && typeof item === "object" && "kind" in item)) {
      return [{ id: LEGACY_CAMPAIGN, name: "Campanha principal", objective: OBJECTIVES.some(item => item.value === legacyObjective) ? legacyObjective : "outro", active: true, metrics: normalizeMetrics(stored) }];
    }
    return normalizeCampaigns(stored);
  } catch { return []; }
}

export type EntryValues = Record<string, number>;
/** Values of one checkpoint, per campaign: `{ campaignId: { metricId: number } }`. */
export type CampaignValues = Record<string, EntryValues>;

/** Keeps only numbers for metrics in each campaign's table; blanks are omitted. */
export function normalizeEntryValues(value: unknown, campaigns: Campaign[]): CampaignValues {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Valores inválidos.");
  const raw = value as Record<string, unknown>, result: CampaignValues = {};
  for (const campaign of campaigns) {
    const input = raw[campaign.id];
    if (!input || typeof input !== "object" || Array.isArray(input)) continue;
    const values: EntryValues = {};
    for (const metric of campaign.metrics) {
      const number = (input as Record<string, unknown>)[metric.id];
      if (number === undefined || number === null || number === "") continue;
      const parsed = typeof number === "number" ? number : Number(String(number).replace(",", "."));
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_VALUE) throw new Error(`Valor inválido em “${metric.label}” (${campaign.name}).`);
      values[metric.id] = Math.round(parsed * 10000) / 10000;
    }
    if (Object.keys(values).length) result[campaign.id] = values;
  }
  return result;
}

const numbersOnly = (value: Record<string, unknown>) => Object.fromEntries(Object.entries(value).filter(([, number]) => typeof number === "number" && Number.isFinite(number))) as EntryValues;

/** Reads stored values; flat values from the first version belong to the legacy campaign. */
export function readEntryValues(value: unknown): CampaignValues {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const raw = value as Record<string, unknown>;
  if (Object.values(raw).some(item => typeof item === "number")) return { [LEGACY_CAMPAIGN]: numbersOnly(raw) };
  const result: CampaignValues = {};
  for (const [id, values] of Object.entries(raw)) if (values && typeof values === "object" && !Array.isArray(values)) result[id] = numbersOnly(values as Record<string, unknown>);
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

// ── Tuesday / Friday schedule ───────────────────────────────────────────────

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
export const weekday = (dateKey: string) => new Date(dateKey + "T12:00:00Z").getUTCDay();
const realDate = (dateKey: string) => { const date = new Date(dateKey + "T12:00:00Z"); return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === dateKey; };
export const isSlotDate = (dateKey: string) => DATE_KEY.test(dateKey) && realDate(dateKey) && [2, 5].includes(weekday(dateKey));
export const slotDay = (dateKey: string) => weekday(dateKey) === 2 ? "Terça" : "Sexta";
export const slotLabel = (dateKey: string) => `${slotDay(dateKey)} ${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}`;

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
export function requiredSlots(today: string, statusSince: string | null): string[] {
  const [tuesday, friday] = weekSlots(today);
  return [addDaysToKey(tuesday, -7), addDaysToKey(friday, -7), tuesday, friday]
    .filter(slot => slot <= today && (!statusSince || slot >= statusSince));
}

export function pendingSlots(today: string, statusSince: string | null, filled: Iterable<string>): string[] {
  const done = new Set(filled);
  return requiredSlots(today, statusSince).filter(slot => !done.has(slot));
}

/** Bell notifications about traffic open the client-care screen of that client. */
export function trafficNotificationHref(dedupeKey?: string | null): string | null {
  const match = /^traffic-(?:slot|renewal):([a-zA-Z0-9_-]+):/.exec(dedupeKey || "");
  return match ? `/clientes?view=traffic&client=${encodeURIComponent(match[1])}` : null;
}

/** Only active accounts with at least one active campaign table are charged for checkpoints. */
export const tracksMetrics = (status: string) => status === "ativo";
