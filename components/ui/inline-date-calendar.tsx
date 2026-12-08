"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Floating } from "@/components/ui/floating";
import { addDaysToKey, dateKeyFromDate, dateKeyToUTCDate, formatDateKeyBR, getTodayKey } from "@/lib/dates";

const months = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const weekdays = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
const dateLabel = (key: string) => new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(dateKeyToUTCDate(key));

/** Calendar opens on the first click and commits a chosen day without a text-entry step. */
export function InlineDateCalendar({ label, value, editable, disabled, onSave }: {
  label: string; value: string; editable: boolean; disabled?: boolean; onSave: (date: string) => Promise<void>;
}) {
  const today = getTodayKey();
  const anchor = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null), lock = useRef(false), baseline = useRef(value);
  const requestFocus = useRef(false), restoreFocus = useRef(false);
  const [open, setOpen] = useState(false), [saving, setSaving] = useState(false), [error, setError] = useState("");
  const [focused, setFocused] = useState(value || today), [month, setMonth] = useState((value || today).slice(0, 7));
  const start = dateKeyToUTCDate(month + "-01"), year = start.getUTCFullYear(), monthIndex = start.getUTCMonth();
  const firstDay = addDaysToKey(month + "-01", -start.getUTCDay());
  const days = Array.from({ length: 42 }, (_, index) => addDaysToKey(firstDay, index));
  const years = Array.from({ length: 41 }, (_, index) => year - 20 + index).filter(item => item >= 1900 && item <= 9999);
  useLayoutEffect(() => {
    if (restoreFocus.current && !saving && !disabled) { restoreFocus.current = false; anchor.current?.focus(); }
    if (open && requestFocus.current && !saving) { requestFocus.current = false; panel.current?.querySelector<HTMLButtonElement>(`[data-day="${focused}"]`)?.focus(); }
  }, [open, focused, saving, disabled]);

  function navigate(nextYear: number, nextMonth: number, focusDay = false) {
    const first = new Date(Date.UTC(nextYear, nextMonth, 1));
    if (first.getUTCFullYear() < 1900 || first.getUTCFullYear() > 9999) return;
    const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    first.setUTCDate(Math.min(dateKeyToUTCDate(focused).getUTCDate(), lastDay));
    const key = dateKeyFromDate(first);
    requestFocus.current = focusDay; setMonth(key.slice(0, 7)); setFocused(key);
  }
  function onDayKey(event: KeyboardEvent, key: string) {
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -dateKeyToUTCDate(key).getUTCDay(), End: 6 - dateKeyToUTCDate(key).getUTCDay() };
    if (event.key === "PageUp" || event.key === "PageDown") { event.preventDefault(); navigate(year, monthIndex + (event.key === "PageUp" ? -1 : 1), true); }
    else if (event.key in offsets) {
      event.preventDefault(); const next = addDaysToKey(key, offsets[event.key]);
      if (next < "1900-01-01" || next > "9999-12-31") return;
      requestFocus.current = true; setFocused(next); setMonth(next.slice(0, 7));
    }
  }
  async function choose(next: string) {
    if (lock.current || disabled) return;
    if (value !== baseline.current) { setError("A data foi atualizada. Feche o calendário e abra novamente para conferir."); return; }
    if (next === value) { setOpen(false); anchor.current?.focus(); return; }
    lock.current = true; setSaving(true); setError("");
    try { await onSave(next); restoreFocus.current = true; setOpen(false); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Não foi possível salvar a data."); }
    finally { lock.current = false; setSaving(false); }
  }
  if (!editable) return <span>{value ? formatDateKeyBR(value) : "—"}</span>;
  return <>
    <button ref={anchor} type="button" aria-label={`${label}: ${value ? formatDateKeyBR(value) : "Selecionar data"}`} aria-haspopup="dialog" aria-expanded={open} disabled={disabled || saving}
      className="inline-flex min-h-9 items-center gap-2 rounded px-1 text-left text-sm text-gray-900 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
      onClick={() => {
        baseline.current = value; const key = value || getTodayKey(); requestFocus.current = true;
        setFocused(key); setMonth(key.slice(0, 7)); setError(""); setOpen(current => !current);
      }}><CalendarDays size={14} className="shrink-0 text-gray-500" />{saving ? "Salvando…" : value ? formatDateKeyBR(value) : "Selecionar data"}</button>
    <Floating anchorRef={anchor} open={open} onClose={() => { if (!lock.current) setOpen(false); }} label={label} width={304} className="p-3">
      <div ref={panel}>
        <div className="mb-3 flex items-center gap-1">
          <button type="button" aria-label="Mês anterior" disabled={saving || disabled || month === "1900-01"} onClick={() => navigate(year, monthIndex - 1)} className="rounded p-2 text-gray-700 hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"><ChevronLeft size={16} /></button>
          <select aria-label="Mês do calendário" value={monthIndex} disabled={saving || disabled} onChange={e => navigate(year, Number(e.target.value))} className="min-w-0 flex-1 rounded bg-white py-2 text-sm font-semibold text-gray-900 focus-visible:ring-2 focus-visible:ring-accent">{months.map((name, index) => <option key={name} value={index}>{name}</option>)}</select>
          <select aria-label="Ano do calendário" value={year} disabled={saving || disabled} onChange={e => navigate(Number(e.target.value), monthIndex)} className="rounded bg-white py-2 text-sm font-semibold text-gray-900 focus-visible:ring-2 focus-visible:ring-accent">{years.map(item => <option key={item} value={item}>{item}</option>)}</select>
          <button type="button" aria-label="Próximo mês" disabled={saving || disabled || month === "9999-12"} onClick={() => navigate(year, monthIndex + 1)} className="rounded p-2 text-gray-700 hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"><ChevronRight size={16} /></button>
        </div>
        <div className="grid grid-cols-7 text-center">{weekdays.map(name => <abbr key={name} title={name} className="pb-2 text-xs font-medium text-gray-600 no-underline">{name[0]}</abbr>)}</div>
        <div role="group" aria-label={`Dias de ${months[monthIndex]} de ${year}`} className="grid grid-cols-7 gap-y-1">
          {days.map(key => <button key={key} data-day={key} type="button" aria-label={dateLabel(key)} aria-pressed={key === value} aria-current={key === today ? "date" : undefined} tabIndex={key === focused ? 0 : -1}
            disabled={saving || disabled || key < "1900-01-01" || key > "9999-12-31"} onKeyDown={event => onDayKey(event, key)} onClick={() => void choose(key)}
            className={`h-9 rounded text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 disabled:opacity-40 ${key === value ? "bg-accent-dark text-white" : key.slice(0, 7) !== month ? "text-gray-500 hover:bg-gray-100" : "text-gray-900 hover:bg-gray-100"} ${key === today && key !== value ? "font-bold underline underline-offset-4" : ""}`}>{Number(key.slice(-2))}</button>)}
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <div className="mt-3 flex justify-between border-t border-gray-100 pt-2">
          <button type="button" disabled={saving || disabled} className="rounded px-2 py-1 text-sm font-medium text-accent-dark hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40" onClick={() => void choose(today)}>Hoje</button>
          <button type="button" disabled={saving || disabled || !value} className="rounded px-2 py-1 text-sm text-gray-700 hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40" onClick={() => void choose("")}>Limpar data</button>
        </div>
      </div>
    </Floating>
  </>;
}
