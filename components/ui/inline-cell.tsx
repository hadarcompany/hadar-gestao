"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Floating } from "@/components/ui/floating";
import { buttonClass, fieldClass, primaryClass } from "@/components/workflows/controls";
import { cn } from "@/lib/utils";

export interface InlineOption { value: string; label: string }

/** One field at a time. The record is saved only on confirmation; failures retain the draft. */
export function InlineCell<T>({ label, value, display, editable = true, onSave, children, className, onOpen }: {
  label: string; value: T; display: ReactNode; editable?: boolean; onSave: (value: T) => Promise<void>;
  children: (value: T, change: (value: T) => void, busy: boolean) => ReactNode;
  className?: string; onOpen?: () => Promise<void>;
}) {
  const anchor = useRef<HTMLButtonElement>(null), controls = useRef<HTMLDivElement>(null), lock = useRef(false), baseline = useRef(value);
  const [open, setOpen] = useState(false), [draft, setDraft] = useState(value), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    if (!open || busy) return;
    const frame = requestAnimationFrame(() => controls.current?.querySelector<HTMLElement>("input:not([disabled]),textarea:not([disabled]),select:not([disabled]),button:not([disabled])")?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open, busy]);
  async function begin() {
    baseline.current = value; setDraft(value); setError(""); setLoadFailed(false); setOpen(true);
    if (onOpen) { setBusy(true); try { await onOpen(); } catch { setLoadFailed(true); setError("Não foi possível carregar as opções. Feche e tente novamente."); } finally { setBusy(false); } }
  }
  async function save() {
    if (lock.current || busy || loadFailed) return;
    if (JSON.stringify(value) !== JSON.stringify(baseline.current)) { setError("Este campo foi atualizado enquanto você editava. Cancele e abra o campo novamente para conferir o valor atual."); return; }
    if (JSON.stringify(draft) === JSON.stringify(value)) { setOpen(false); anchor.current?.focus(); return; }
    lock.current = true; setBusy(true); setError("");
    try { await onSave(draft); setOpen(false); anchor.current?.focus(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Não foi possível salvar. Tente novamente."); }
    finally { lock.current = false; setBusy(false); }
  }
  if (!editable) return <span className={className}>{display}</span>;
  return <>
    <button ref={anchor} type="button" onClick={event => { event.stopPropagation(); void begin(); }}
      aria-label={`Editar ${label}`} aria-haspopup="dialog" aria-expanded={open} title={`Clique para editar ${label}`}
      className={cn("inline-block min-h-7 w-full max-w-full rounded px-1 -mx-1 text-left hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50", className)}>{display}</button>
    <Floating anchorRef={anchor} open={open} onClose={() => { if (!lock.current) setOpen(false); }} label={`Editar ${label}`} width={288} className="max-w-[calc(100vw-16px)] max-h-[calc(100dvh-24px)] overflow-y-auto p-3">
      <form aria-label={`Editar ${label}`} className="space-y-3" onSubmit={event => { event.preventDefault(); void save(); }}>
        <p className="text-sm font-semibold text-gray-900">{label}</p>
        <div ref={controls}>{children(draft, setDraft, busy)}</div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2"><button type="button" className={buttonClass} disabled={lock.current} onClick={() => { setOpen(false); anchor.current?.focus(); }}>Cancelar</button><button type="submit" className={primaryClass} disabled={busy || loadFailed}>{busy ? "Salvando…" : "Salvar"}</button></div>
      </form>
    </Floating>
  </>;
}

export function InlineField({ label, value, display, editable, onSave, type = "text", options = [], loadOptions, required, min, max, maxLength, className }: {
  label: string; value: string; display: ReactNode; editable?: boolean; onSave: (value: string) => Promise<void>;
  type?: "text" | "textarea" | "date" | "number" | "select" | "email"; options?: InlineOption[];
  loadOptions?: () => Promise<InlineOption[]>; required?: boolean; min?: number; max?: number; maxLength?: number; className?: string;
}) {
  const [loaded, setLoaded] = useState<InlineOption[] | null>(null);
  return <InlineCell label={label} value={value} display={display} editable={editable} onSave={async draft => { if (required && !draft.trim()) throw new Error("Preencha este campo antes de salvar."); await onSave(draft); }} className={className}
    onOpen={loadOptions ? async () => { setLoaded(await loadOptions()); } : undefined}>
    {(draft, change, busy) => type === "select" ? <select aria-label={label} className={fieldClass} value={draft} onChange={e => change(e.target.value)} disabled={busy} required={required}>{(loaded || options).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
      : type === "textarea" ? <textarea aria-label={label} className={fieldClass} rows={4} maxLength={maxLength} value={draft} onChange={e => change(e.target.value)} disabled={busy} required={required} />
      : <input aria-label={label} className={fieldClass} type={type} value={draft} onChange={e => change(e.target.value)} disabled={busy} required={required} min={min} max={max} maxLength={maxLength} step={type === "number" ? "any" : undefined} />}
  </InlineCell>;
}
