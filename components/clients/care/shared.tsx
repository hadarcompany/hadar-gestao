"use client";

import type { MetricDefinition, EntryValues } from "@/lib/traffic/metrics";
import type { Tone } from "@/lib/traffic/analysis";
import type { OperationFields } from "@/lib/client-operations";

export interface TrafficProfile {
  status: string; inactiveReason: string; inactiveNote: string; objective: string;
  hasConversionReport: boolean; ownerId: string | null; notes: string;
  metrics: MetricDefinition[]; statusSince: string | null; version: number; updatedAt: string | null;
}
export interface TrafficEntry { slotDate: string; values: EntryValues; notes: string; updatedAt: string; updatedBy: string | null }
export interface HealthScore {
  id: string; month: number; year: number; observations: string | null;
  satisfactionDelivery: number; serviceQuality: number; deadlineCompliance: number; perceivedResult: number; npsScore: number;
  respondsTimely: number; changeVolume: number; complaints: number; outOfScope: number; financiallyWorth: number;
  churnAvg: number; qualityAvg: number;
}
export interface OperationRow { fields: OperationFields; version: number; checkedAt: string | null; updatedAt: string }
export interface CareDetail {
  today: string;
  client: { id: string; name: string; phone: string | null; logoUrl: string | null };
  profile: TrafficProfile; pending: string[]; entries: TrafficEntry[]; scores: HealthScore[]; operations: OperationRow | null;
}

export const toneClasses: Record<Tone, string> = {
  good: "border-emerald-200 bg-emerald-50 text-emerald-900",
  warn: "border-amber-200 bg-amber-50 text-amber-900",
  bad: "border-red-200 bg-red-50 text-red-900",
  info: "border-blue-200 bg-blue-50 text-blue-900",
};

export function Pill({ tone, children, title }: { tone: Tone | "muted"; children: React.ReactNode; title?: string }) {
  const classes = tone === "muted" ? "border-gray-200 bg-gray-50 text-gray-600" : toneClasses[tone];
  return <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${classes}`}>{children}</span>;
}

export function Card({ title, description, actions, children, className = "" }: { title?: string; description?: string; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-gray-200 bg-white p-5 ${className}`}>
    {(title || actions) && <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>{title && <h3 className="text-base font-semibold text-gray-900">{title}</h3>}{description && <p className="mt-0.5 text-sm text-gray-600">{description}</p>}</div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>}
    {children}
  </section>;
}

export const healthTone = (avg: number): Tone => avg >= 4 ? "good" : avg >= 2.5 ? "warn" : "bad";
export const healthLabel = (avg: number) => avg >= 4 ? "Saudável" : avg >= 2.5 ? "Atenção" : "Crítico";

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; }
  catch { return false; }
}
