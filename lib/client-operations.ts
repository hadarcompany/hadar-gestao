export interface OperationFields {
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
  observation: "", channels: "", creditDueDay: null, paymentMethod: "", creditStatus: "",
  budgetCents: 0, temperature: "", relationship: false, mentalMapUrl: "", googleBusinessUrl: "",
};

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
