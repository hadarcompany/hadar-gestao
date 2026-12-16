"use client";

import { useId, useState } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import type { Campaign, CampaignValues } from "@/lib/traffic/metrics";
import type { Tone } from "@/lib/traffic/analysis";
import type { OperationFields } from "@/lib/client-operations";

// ── Data shapes ─────────────────────────────────────────────────────────────

export interface TrafficProfile {
  status: string; inactiveReason: string; inactiveNote: string;
  hasConversionReport: boolean; ownerId: string | null; notes: string;
  campaigns: Campaign[]; statusSince: string | null; version: number; updatedAt: string | null;
}
export interface TrafficEntry { slotDate: string; values: CampaignValues; notes: string; updatedAt: string; updatedBy: string | null }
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

// ── Visual language (Navy tokens, calm Apple-like hierarchy) ────────────────

export const heading = "font-[family-name:var(--font-brand-heading)] tracking-[-0.02em]";
export const label = "text-xs font-medium text-gray-500";
export const toneText: Record<Tone | "muted", string> = { good: "text-emerald-700", warn: "text-amber-700", bad: "text-red-700", info: "text-accent-dark", muted: "text-gray-500" };
export const toneDot: Record<Tone | "muted", string> = { good: "bg-emerald-500", warn: "bg-amber-500", bad: "bg-red-500", info: "bg-accent", muted: "bg-gray-300" };
export const toneSoft: Record<Tone | "muted", string> = { good: "bg-emerald-50", warn: "bg-amber-50", bad: "bg-red-50", info: "bg-accent/10", muted: "bg-gray-100" };
const ringColor: Record<Tone | "muted", string> = { good: "text-emerald-500", warn: "text-amber-500", bad: "text-red-500", info: "text-accent", muted: "text-gray-300" };

export const scoreTone = (score: number | null | undefined): Tone | "muted" => score == null ? "muted" : score >= 60 ? "good" : score >= 40 ? "warn" : "bad";
export const healthTone = (avg: number): Tone => avg >= 4 ? "good" : avg >= 2.5 ? "warn" : "bad";
export const healthLabel = (avg: number) => avg >= 4 ? "Saudável" : avg >= 2.5 ? "Atenção" : "Crítico";

/** Grouped surface. Cards exist only to group; hierarchy comes from type and space. */
export function Panel({ title, subtitle, actions, children, className = "", padded = true }: {
  title?: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; padded?: boolean;
}) {
  return <section className={`rounded-[18px] border border-gray-200/70 bg-white ${padded ? "p-5 sm:p-6" : ""} ${className}`}>
    {(title || actions) && <header className={`flex flex-wrap items-start justify-between gap-3 ${padded ? "mb-5" : "px-5 pt-5 sm:px-6 sm:pt-6 mb-3"}`}>
      <div className="min-w-0">{title && <h3 className={`text-[17px] font-semibold text-gray-900 ${heading}`}>{title}</h3>}
        {subtitle && <p className="mt-1 text-[13px] leading-5 text-gray-500">{subtitle}</p>}</div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>}
    {children}
  </section>;
}

/** Status: a 6px semantic dot always followed by its label. */
export function Dot({ tone, children, className = "" }: { tone: Tone | "muted"; children?: React.ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium ${toneText[tone]} ${className}`}>
    <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${toneDot[tone]}`} />{children}
  </span>;
}

/** Circular score (0–100). */
export function ScoreRing({ score, size = 44, stroke = 4, caption }: { score: number | null; size?: number; stroke?: number; caption?: string }) {
  const radius = (size - stroke) / 2, length = 2 * Math.PI * radius, tone = scoreTone(score);
  return <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} role="img" aria-label={score == null ? "Sem nota" : `Nota ${score} de 100`}>
    <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} className="stroke-gray-100" />
      {score != null && <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} strokeLinecap="round" stroke="currentColor"
        strokeDasharray={length} strokeDashoffset={length * (1 - Math.max(0, Math.min(100, score)) / 100)} className={`${ringColor[tone]} transition-[stroke-dashoffset] duration-700 ease-out`} />}
    </svg>
    <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
      <span className={`font-semibold tabular-nums text-gray-900 ${heading}`} style={{ fontSize: size * 0.3 }}>{score ?? "–"}</span>
      {caption && <span className="mt-0.5 text-[10px] font-medium text-gray-500">{caption}</span>}
    </span>
  </span>;
}

/** Tiny smooth trend line; values may contain gaps (null). */
export function Sparkline({ values, width = 96, height = 28, tone = "info" }: { values: (number | null)[]; width?: number; height?: number; tone?: Tone | "muted" }) {
  const id = useId().replace(/:/g, "");
  const points = values.map((value, index) => ({ x: values.length < 2 ? width / 2 : (index / (values.length - 1)) * width, value })).filter((point): point is { x: number; value: number } => point.value != null);
  if (points.length < 2) return <span className="inline-block text-xs text-gray-400" style={{ width }}>—</span>;
  const max = Math.max(...points.map(point => point.value)), min = Math.min(...points.map(point => point.value));
  const span = max - min || 1, y = (value: number) => height - 3 - ((value - min) / span) * (height - 6);
  const path = points.map((point, index) => {
    if (!index) return `M${point.x},${y(point.value)}`;
    const previous = points[index - 1], mid = (previous.x + point.x) / 2;
    return `C${mid},${y(previous.value)} ${mid},${y(point.value)} ${point.x},${y(point.value)}`;
  }).join(" ");
  const last = points[points.length - 1];
  return <svg width={width} height={height} className={ringColor[tone]} aria-hidden="true">
    <defs><linearGradient id={`spark-${id}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity="0.22" /><stop offset="100%" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs>
    <path d={`${path} L${last.x},${height} L${points[0].x},${height} Z`} fill={`url(#spark-${id})`} />
    <path d={path} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" />
    <circle cx={last.x} cy={y(last.value)} r={2.5} fill="currentColor" />
  </svg>;
}

/** iOS-style segmented control. */
export function Segmented<T extends string>({ value, onChange, options, label: name }: { value: T; onChange: (value: T) => void; options: { value: T; label: React.ReactNode; count?: number }[]; label: string }) {
  return <div role="tablist" aria-label={name} className="inline-flex max-w-full overflow-x-auto rounded-xl bg-gray-100 p-1">
    {options.map(option => <button key={option.value} type="button" role="tab" aria-selected={value === option.value} onClick={() => onChange(option.value)}
      className={`inline-flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] px-3.5 text-[13px] font-medium transition-all duration-200 active:scale-[0.98] ${value === option.value ? "bg-white text-gray-900 shadow-[0_1px_3px_rgb(14_8_32/0.12)]" : "text-gray-600 hover:text-gray-900"}`}>
      {option.label}{option.count !== undefined && <span className={`tabular-nums ${value === option.value ? "text-gray-500" : "text-gray-400"}`}>{option.count}</span>}
    </button>)}
  </div>;
}

/** Secondary content stays one tap away instead of crowding the screen. */
export function Disclosure({ summary, children, defaultOpen = false }: { summary: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return <div>
    <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="group inline-flex min-h-9 items-center gap-1.5 rounded-lg text-[13px] font-medium text-accent-dark hover:opacity-80">
      {summary}<ChevronDown size={15} className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
    </button>
    {open && <div id={id} className="mt-3 animate-in fade-in slide-in-from-top-1 duration-200">{children}</div>}
  </div>;
}

/** Calm notification row: tinted icon, one line, optional action. */
export function Notice({ tone, icon: Icon, title, detail, action }: { tone: Tone; icon: LucideIcon; title: string; detail?: React.ReactNode; action?: React.ReactNode }) {
  return <div className="flex items-center gap-3 rounded-2xl border border-gray-200/70 bg-white px-4 py-3">
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${toneSoft[tone]} ${toneText[tone]}`}><Icon size={17} /></span>
    <div className="min-w-0 flex-1"><p className="text-sm font-medium text-gray-900">{title}</p>{detail && <p className="text-[13px] text-gray-500">{detail}</p>}</div>
    {action}
  </div>;
}

export function Avatar({ name, src, size = 40 }: { name: string; src: string | null; size?: number }) {
  return <span className="flex shrink-0 items-center justify-center overflow-hidden rounded-[30%] bg-gray-100 text-sm font-semibold text-gray-600 ring-1 ring-gray-200/70" style={{ width: size, height: size }}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : name.charAt(0).toUpperCase()}
  </span>;
}

export const quietButton = "inline-flex min-h-9 items-center gap-2 rounded-xl px-3 text-[13px] font-medium text-gray-700 transition-colors hover:bg-gray-100 active:scale-[0.98] disabled:opacity-50";
export const softButton = "inline-flex min-h-9 items-center gap-2 rounded-xl bg-gray-100 px-3.5 text-[13px] font-medium text-gray-900 transition-colors hover:bg-gray-200 active:scale-[0.98] disabled:opacity-50";
export const solidButton = "inline-flex min-h-9 items-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-white transition-colors hover:bg-accent-dark active:scale-[0.98] disabled:opacity-50";

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; }
  catch { return false; }
}
