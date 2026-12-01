"use client";

import { useState, useRef, useEffect, useId } from "react";
import { X, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

interface Option {
  value: string;
  label: string;
}

interface MultiSelectProps {
  label?: string;
  options: Option[];
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  allowCustom?: boolean;
  disabled?: boolean;
}

export function MultiSelect({ label, options, value, onChange, placeholder, allowCustom, disabled = false }: MultiSelectProps) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const filtered = options.filter(
    (o) => o.label.toLowerCase().includes(search.toLowerCase()) && !value.includes(o.value)
  );

  function toggle(val: string) {
    if (value.includes(val)) onChange(value.filter((v) => v !== val));
    else onChange([...value, val]);
  }

  function addCustom() {
    if (search.trim() && allowCustom && !value.includes(search.trim())) {
      onChange([...value, search.trim()]);
      setSearch("");
    }
  }

  const getLabel = (val: string) => options.find((o) => o.value === val)?.label ?? val;

  return (
    <div className="relative space-y-1.5" ref={ref}>
      {label && (
        <label className="block text-xs text-gray-500 uppercase tracking-wider font-medium">{label}</label>
      )}
      <div
        role="combobox"
        tabIndex={disabled ? -1 : 0}
        aria-label={label || placeholder || "Selecionar opções"}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listId : undefined}
        aria-disabled={disabled}
        className={cn(
          "min-h-[38px] px-3 py-1.5 bg-gray-100 border border-gray-200 rounded-lg cursor-pointer flex flex-wrap gap-1.5 items-center",
          open && "border-accent-dark/50 ring-1 ring-accent-dark/20"
        )}
        onClick={() => { if (!disabled) setOpen(true); }}
        onKeyDown={e => { if (disabled) return; if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(previous => !previous); } if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); } }}
      >
        {value.map((v) => (
          <span key={v} className="flex items-center gap-1 text-xs bg-accent-dark/20 text-accent px-2 py-0.5 rounded-full">
            {getLabel(v)}
            <button type="button" disabled={disabled} aria-label={`Remover ${getLabel(v)}`} className="hover:text-gray-900" onClick={e => { e.stopPropagation(); toggle(v); }}><X size={12} /></button>
          </span>
        ))}
        {value.length === 0 && <span className="text-sm text-gray-400">{placeholder}</span>}
        <ChevronDown size={14} className="ml-auto text-gray-400" />
      </div>
      {open && (
        <div className="absolute inset-x-0 top-full mt-1 bg-gray-100 border border-gray-200 rounded-lg shadow-xl overflow-hidden z-50">
          <input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={label ? `Buscar em ${label}` : "Buscar opções"}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); } }}
            placeholder="Buscar..."
            className="w-full px-3 py-2 bg-transparent text-sm text-gray-900 placeholder-gray-400 border-b border-gray-200 focus:outline-none"
          />
          <div id={listId} role="listbox" aria-label={label || "Opções"} aria-multiselectable="true" className="max-h-40 overflow-y-auto">
            {filtered.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => { toggle(opt.value); setSearch(""); }}
                className="w-full text-left px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 transition-colors"
              >
                {opt.label}
              </button>
            ))}
            {filtered.length === 0 && search && allowCustom && (
              <button
                type="button"
                onClick={addCustom}
                className="w-full text-left px-3 py-2 text-sm text-accent hover:bg-gray-100"
              >
                + Adicionar &quot;{search}&quot;
              </button>
            )}
            {filtered.length === 0 && !search && (
              <p className="px-3 py-2 text-xs text-gray-400">Sem opções</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
