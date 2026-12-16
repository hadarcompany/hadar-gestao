"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, Wand2 } from "lucide-react";
import { fieldClass, ErrorNotice } from "@/components/workflows/controls";
import { quietButton as buttonClass, solidButton as primaryClass } from "./shared";
import { CATALOG_BY_KIND, METRIC_CATALOG, OBJECTIVES, catalogDefinition, parseLocaleNumber, presetMetrics, type MetricDefinition, type MetricUnit } from "@/lib/traffic/metrics";

const UNIT_LABELS: Record<MetricUnit, string> = { number: "Número", currency: "Valor (R$)", percent: "Porcentagem (%)", decimal: "Decimal" };
const randomId = () => "custom_" + Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, "a").padEnd(6, "x");

/** Per-client metric table: each client follows the metrics that make sense for it. */
export function MetricTableEditor({ initial, objective, withSales, onCancel, onSave, saveLabel = "Salvar tabela" }: {
  initial: MetricDefinition[]; objective: string; withSales: boolean; saveLabel?: string;
  onCancel: () => void; onSave: (metrics: MetricDefinition[]) => Promise<void>;
}) {
  const [metrics, setMetrics] = useState<MetricDefinition[]>(initial);
  const [targets, setTargets] = useState<Record<string, string>>(() => Object.fromEntries(initial.map(metric => [metric.id, metric.target === null ? "" : String(metric.target).replace(".", ",")])));
  const [catalogKind, setCatalogKind] = useState("");
  const [custom, setCustom] = useState({ label: "", unit: "number" as MetricUnit, direction: "higher" as "higher" | "lower" });
  const [saving, setSaving] = useState(false), [error, setError] = useState("");
  const available = METRIC_CATALOG.filter(metric => !metrics.some(item => item.id === metric.kind));
  const objectiveLabel = OBJECTIVES.find(item => item.value === objective)?.label;

  const update = (id: string, patch: Partial<MetricDefinition>) => setMetrics(list => list.map(metric => metric.id === id ? { ...metric, ...patch } : metric));
  const move = (index: number, delta: number) => setMetrics(list => {
    const next = [...list], target = index + delta;
    if (target < 0 || target >= next.length) return list;
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  });

  function applyPreset() {
    const preset = presetMetrics(objective || "outro", withSales);
    setMetrics(preset); setTargets({});
  }

  async function save() {
    setError("");
    const final: MetricDefinition[] = [];
    for (const metric of metrics) {
      const raw = targets[metric.id] || "";
      const target = parseLocaleNumber(raw);
      if (Number.isNaN(target)) { setError(`Meta inválida em “${metric.label}”.`); return; }
      if (!metric.label.trim()) { setError("Todas as métricas precisam de nome."); return; }
      final.push({ ...metric, label: metric.label.trim(), target });
    }
    setSaving(true);
    try { await onSave(final); }
    catch (failure) { setError((failure as Error).message); }
    finally { setSaving(false); }
  }

  return <div className="space-y-5">
    <p className="text-[13px] leading-5 text-gray-500">Escolha as métricas desta campanha, na ordem em que quer ver. A meta é opcional: quando preenchida, a nota usa a meta no lugar da referência de mercado.</p>
    {!metrics.length && <div className="rounded-xl border border-dashed border-gray-300 p-5 text-center">
      <p className="text-sm text-gray-700">Nenhuma métrica ainda.</p>
      <button type="button" className={`${primaryClass} mt-3 inline-flex items-center gap-2`} onClick={applyPreset}><Wand2 size={16} />Começar com a sugestão{objectiveLabel ? ` para ${objectiveLabel}` : ""}</button>
    </div>}
    {!!metrics.length && <div className="overflow-x-auto rounded-2xl border border-gray-200/70">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="bg-gray-50 text-xs text-gray-600"><tr><th className="px-3 py-2">Métrica</th><th className="px-3 py-2">Tipo</th><th className="px-3 py-2">Meta</th><th className="px-3 py-2 text-right">Ordem</th></tr></thead>
        <tbody>{metrics.map((metric, index) => {
          const catalog = CATALOG_BY_KIND.get(metric.kind);
          return <tr key={metric.id} className="border-t border-gray-100">
            <td className="px-3 py-2"><input aria-label={`Nome da métrica ${index + 1}`} className={fieldClass} value={metric.label} maxLength={80} onChange={e => update(metric.id, { label: e.target.value })} />
              {catalog?.derived && <p className="mt-1 text-xs text-gray-500">Calculada automaticamente se ficar em branco. {catalog.hint}</p>}</td>
            <td className="px-3 py-2 text-xs text-gray-600">{catalog ? UNIT_LABELS[catalog.unit] : <>{UNIT_LABELS[metric.unit]}<br />Personalizada · {metric.direction === "higher" ? "maior é melhor" : "menor é melhor"}</>}</td>
            <td className="px-3 py-2"><input aria-label={`Meta de ${metric.label}`} inputMode="decimal" className={`${fieldClass} w-32`} placeholder={metric.direction === "higher" ? "mínimo" : "máximo"} value={targets[metric.id] || ""} onChange={e => setTargets(current => ({ ...current, [metric.id]: e.target.value }))} /></td>
            <td className="px-3 py-2"><div className="flex justify-end gap-1">
              <button type="button" className={buttonClass} aria-label={`Subir ${metric.label}`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={14} /></button>
              <button type="button" className={buttonClass} aria-label={`Descer ${metric.label}`} disabled={index === metrics.length - 1} onClick={() => move(index, 1)}><ArrowDown size={14} /></button>
              <button type="button" className={`${buttonClass} text-red-700`} aria-label={`Remover ${metric.label}`} onClick={() => setMetrics(list => list.filter(item => item.id !== metric.id))}><Trash2 size={14} /></button>
            </div></td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-2 rounded-2xl bg-gray-50 p-4">
        <p className="text-sm font-medium text-gray-800">Adicionar métrica do Facebook</p>
        <div className="flex gap-2">
          <select aria-label="Métrica do catálogo" className={fieldClass} value={catalogKind} onChange={e => setCatalogKind(e.target.value)}>
            <option value="">Selecione…</option>
            {available.map(metric => <option key={metric.kind} value={metric.kind}>{metric.label}{metric.derived ? " (automática)" : ""}</option>)}
          </select>
          <button type="button" className={`${buttonClass} inline-flex items-center gap-1`} disabled={!catalogKind} onClick={() => { setMetrics(list => [...list, catalogDefinition(catalogKind)]); setCatalogKind(""); }}><Plus size={14} />Adicionar</button>
        </div>
      </div>
      <div className="space-y-2 rounded-2xl bg-gray-50 p-4">
        <p className="text-sm font-medium text-gray-800">Criar métrica personalizada</p>
        <input aria-label="Nome da métrica personalizada" className={fieldClass} placeholder="Ex.: Agendamentos, Visitas à loja" maxLength={80} value={custom.label} onChange={e => setCustom({ ...custom, label: e.target.value })} />
        <div className="flex flex-wrap gap-2">
          <select aria-label="Formato" className={`${fieldClass} w-auto`} value={custom.unit} onChange={e => setCustom({ ...custom, unit: e.target.value as MetricUnit })}>{Object.entries(UNIT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          <select aria-label="Direção" className={`${fieldClass} w-auto`} value={custom.direction} onChange={e => setCustom({ ...custom, direction: e.target.value as "higher" | "lower" })}><option value="higher">Maior é melhor</option><option value="lower">Menor é melhor</option></select>
          <button type="button" className={`${buttonClass} inline-flex items-center gap-1`} disabled={!custom.label.trim()} onClick={() => { setMetrics(list => [...list, { id: randomId(), kind: "custom", label: custom.label.trim(), unit: custom.unit, direction: custom.direction, target: null }]); setCustom({ label: "", unit: "number", direction: "higher" }); }}><Plus size={14} />Criar</button>
        </div>
      </div>
    </div>
    {!!metrics.length && <button type="button" className="text-sm text-accent-dark hover:underline" onClick={applyPreset}>Substituir pela sugestão{objectiveLabel ? ` para ${objectiveLabel}` : ""}</button>}
    <ErrorNotice error={error} />
    <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
      <button type="button" className={buttonClass} disabled={saving} onClick={onCancel}>Cancelar</button>
      <button type="button" className={primaryClass} disabled={saving} onClick={() => void save()}>{saving ? "Salvando…" : saveLabel}</button>
    </div>
  </div>;
}
