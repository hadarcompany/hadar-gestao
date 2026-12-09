"use client";
import { Loader2 } from "lucide-react";
import { useBrand } from "@/contexts/brand-context";
import { InlineBrandLoading } from "@/components/brand/loading-screen";

/** Honest indeterminate progress: do not invent a percentage or a remaining time. */
export function TaskLoading({ label = "Carregando tarefas…", compact = false }: { label?: string; compact?: boolean }) {
  const brand = useBrand();
  if (brand === "hadar" && !compact) return <InlineBrandLoading label={label} />;
  return <div role="status" aria-live="polite" className={`flex items-center justify-center gap-3 text-sm text-gray-600 ${compact ? "py-4" : "min-h-48 rounded-xl border border-gray-200 bg-white px-4 py-12"}`}>
    <Loader2 size={compact ? 18 : 24} aria-hidden="true" className="shrink-0 animate-spin text-accent-dark motion-reduce:animate-none" />
    <span>{label}</span>
  </div>;
}
