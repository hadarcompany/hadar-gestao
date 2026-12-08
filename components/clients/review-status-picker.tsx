"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Floating } from "@/components/ui/floating";
import { REVIEW_STATUSES } from "@/lib/client-operations";

const colors: Record<string, string> = {
  conferido: "bg-blue-600 text-white",
  parado: "bg-orange-700 text-white",
  aguardando_pagamento: "bg-pink-700 text-white",
  cliente_novo: "bg-purple-700 text-white",
  aguardando_material: "bg-teal-700 text-white",
  social_media: "bg-rose-700 text-white",
  falha_pagamento: "bg-red-700 text-white",
};
const options = [{ value: "", label: "Não informado" }, ...REVIEW_STATUSES];

export function ReviewStatusPicker({ value, clientName, editable, disabled, onSave }: {
  value: string; clientName: string; editable: boolean; disabled?: boolean; onSave: (value: string) => Promise<void>;
}) {
  const anchor = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null), lock = useRef(false);
  const restoreFocus = useRef(false);
  const baseline = useRef(value);
  const [open, setOpen] = useState(false), [saving, setSaving] = useState(false), [error, setError] = useState("");
  const style = colors[value] || "bg-gray-100 text-gray-800";
  const label = options.find(option => option.value === value)?.label || "Não informado";
  useLayoutEffect(() => {
    if (restoreFocus.current && !saving && !disabled) { restoreFocus.current = false; anchor.current?.focus(); }
    if (open && !saving) (panel.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]') || panel.current?.querySelector<HTMLButtonElement>("button"))?.focus();
  }, [open, saving, disabled]);

  async function choose(next: string) {
    if (lock.current || disabled) return;
    if (value !== baseline.current) { setError("O status foi atualizado. Feche a lista e abra novamente para conferir."); return; }
    if (next === value) { setOpen(false); anchor.current?.focus(); return; }
    lock.current = true; setSaving(true); setError("");
    try { await onSave(next); restoreFocus.current = true; setOpen(false); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Não foi possível salvar o status."); }
    finally { lock.current = false; setSaving(false); }
  }

  if (!editable) return <span className={`inline-block rounded px-3 py-2 text-sm font-medium ${style}`}>{label}</span>;
  return <>
    <button ref={anchor} type="button" aria-label={`Status — ${clientName}: ${label}`} aria-haspopup="dialog" aria-expanded={open} disabled={disabled || saving}
      className={`flex min-h-9 w-full items-center justify-between gap-2 rounded px-3 py-2 text-left text-sm font-medium hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 disabled:opacity-60 ${style}`}
      onClick={() => { baseline.current = value; setError(""); setOpen(current => !current); }}><span>{saving ? "Salvando…" : label}</span><ChevronDown size={14} className="shrink-0" /></button>
    <Floating anchorRef={anchor} open={open} onClose={() => { if (!lock.current) setOpen(false); }} label={`Status — ${clientName}`} width={272} className="p-2">
      <div ref={panel} className="space-y-1.5" onKeyDown={event => {
        const buttons = [...(panel.current?.querySelectorAll<HTMLButtonElement>("button") || [])];
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === "ArrowDown" ? (index + 1) % buttons.length : event.key === "ArrowUp" ? (index + buttons.length - 1) % buttons.length : event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : null;
        if (next !== null) { event.preventDefault(); buttons[next]?.focus(); }
      }}>
        {options.map(option => <button key={option.value} type="button" aria-pressed={value === option.value} disabled={saving || disabled}
          className={`flex min-h-9 w-full items-center justify-between gap-2 rounded px-3 py-2 text-left text-sm font-medium hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 disabled:opacity-60 ${colors[option.value] || "bg-gray-100 text-gray-800"}`}
          onClick={() => void choose(option.value)}>{option.label}{value === option.value && <Check size={16} className="shrink-0" />}</button>)}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </Floating>
  </>;
}
