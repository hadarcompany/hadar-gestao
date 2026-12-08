export interface OperationFields {
  reviewStatus: string;
  reviewDate: string;
  observation: string;
  channels: string;
  creditDueDay: number | null;
  paymentMethod: string;
  creditStatus: string;
  budgetCents: number;
  temperature: string;
  relationship: boolean;
  mentalMapUrl: string;
  googleBusinessUrl: string;
}

export const EMPTY_OPERATION_FIELDS: OperationFields = {
  reviewStatus: "", reviewDate: "",
  observation: "", channels: "", creditDueDay: null, paymentMethod: "", creditStatus: "",
  budgetCents: 0, temperature: "", relationship: false, mentalMapUrl: "", googleBusinessUrl: "",
};

export const REVIEW_STATUSES = [
  { value: "conferido", label: "Conferido" },
  { value: "parado", label: "Parado" },
  { value: "aguardando_pagamento", label: "Aguardando pagamento" },
  { value: "cliente_novo", label: "Cliente novo" },
  { value: "aguardando_material", label: "Aguardando material" },
  { value: "social_media", label: "Social media" },
  { value: "falha_pagamento", label: "Falha no pagamento" },
];

export function validReviewDate(value: string): boolean {
  if (value === "") return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1900-01-01" || value > "9999-12-31") return false;
  const date = new Date(value + "T00:00:00.000Z");
  return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Preserve existing confirmations without making a new cycle clear the visible status. */
export function operationReviewState(operation: { fields?: unknown; checkedAt?: string | Date | null } | null | undefined) {
  const raw = operation?.fields && typeof operation.fields === "object" ? operation.fields as Record<string, unknown> : {};
  const date = operation?.checkedAt ? new Date(operation.checkedAt) : null;
  const legacyDate = date && !isNaN(date.getTime()) ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(date) : "";
  return {
    reviewStatus: typeof raw.reviewStatus === "string" ? raw.reviewStatus : legacyDate ? "conferido" : "",
    reviewDate: typeof raw.reviewDate === "string" ? raw.reviewDate : legacyDate,
  };
}

export const AD_CHANNELS = ["META", "Google Ads", "TikTok Ads", "LinkedIn Ads", "Pinterest Ads"];

/** Keep older/custom channels when presenting the new multiple-choice control. */
export function selectedChannels(value: string): string[] {
  const aliases: Record<string, string> = {
    meta: "META", "meta ads": "META", facebook: "META", instagram: "META",
    google: "Google Ads", "google ads": "Google Ads", tiktok: "TikTok Ads",
    "tiktok ads": "TikTok Ads", linkedin: "LinkedIn Ads", "linkedin ads": "LinkedIn Ads",
    pinterest: "Pinterest Ads", "pinterest ads": "Pinterest Ads",
  };
  return [...new Set(value.split(/[,;|+\n]|\s+e\s+/i).map(part => part.trim()).filter(Boolean)
    .map(part => aliases[part.toLocaleLowerCase("pt-BR")] || part))];
}

export function operationFields(value: unknown): OperationFields {
  return { ...EMPTY_OPERATION_FIELDS, ...(value && typeof value === "object" && !Array.isArray(value) ? value : {}) };
}

export function safeOperationLink(value: string): string | null {
  try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : null; }
  catch { return null; }
}
