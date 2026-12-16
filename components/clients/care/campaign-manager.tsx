"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { fieldClass, ErrorNotice } from "@/components/workflows/controls";
import { OBJECTIVES, metricsMismatch, objectiveLabel, presetMetrics, retargetMetrics, type Campaign } from "@/lib/traffic/metrics";
import { MetricTableEditor } from "./metric-table-editor";
import { Dot, quietButton, softButton, solidButton } from "./shared";

const newId = () => "camp_" + Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, "a").padEnd(6, "x");

/** One client, several campaigns (VIP group, awareness, sales…), each with its own table. */
export function CampaignManager({ initial, withSales, startWith = null, onCancel, onSave }: {
  initial: Campaign[]; withSales: boolean; startWith?: string | null; onCancel: () => void; onSave: (campaigns: Campaign[]) => Promise<void>;
}) {
  const [campaigns, setCampaigns] = useState<Campaign[]>(initial);
  const [editing, setEditing] = useState<string | null>(startWith);
  const [draft, setDraft] = useState({ name: "", objective: "whatsapp" });
  const [saving, setSaving] = useState(false), [error, setError] = useState("");
  const update = (id: string, patch: Partial<Campaign>) => setCampaigns(list => list.map(campaign => campaign.id === id ? { ...campaign, ...patch } : campaign));
  const current = campaigns.find(campaign => campaign.id === editing);

  if (current) return <div className="space-y-4">
    <button type="button" className={quietButton} onClick={() => setEditing(null)}><ChevronLeft size={16} />Campanhas</button>
    <div><p className="text-base font-semibold text-gray-900">{current.name}</p><p className="text-[13px] text-gray-500">Objetivo: {objectiveLabel(current.objective)}</p></div>
    <MetricTableEditor initial={current.metrics} objective={current.objective} withSales={withSales}
      onCancel={() => setEditing(null)} onSave={async metrics => { update(current.id, { metrics }); setEditing(null); }} saveLabel="Aplicar" />
  </div>;

  async function save() {
    setError("");
    if (campaigns.some(campaign => !campaign.name.trim())) { setError("Dê um nome para cada campanha."); return; }
    setSaving(true);
    try { await onSave(campaigns.map(campaign => ({ ...campaign, name: campaign.name.trim() }))); }
    catch (failure) { setError((failure as Error).message); }
    finally { setSaving(false); }
  }

  return <div className="space-y-5">
    <p className="text-[13px] leading-5 text-gray-500">Cada campanha tem o próprio objetivo e as próprias métricas. Campanhas pausadas saem do preenchimento de terça e sexta, mas o histórico fica guardado.</p>
    {campaigns.length > 0 && <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200/70">
      {campaigns.map(campaign => <li key={campaign.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
        <input aria-label="Nome da campanha" className={`${fieldClass} min-w-[10rem] flex-1`} maxLength={60} value={campaign.name} onChange={e => update(campaign.id, { name: e.target.value })} />
        <select aria-label={`Objetivo de ${campaign.name}`} className={`${fieldClass} w-auto`} value={campaign.objective} onChange={e => update(campaign.id, { objective: e.target.value, metrics: retargetMetrics(campaign.metrics, e.target.value, withSales) })}>
          {OBJECTIVES.map(objective => <option key={objective.value} value={objective.value}>{objective.label}</option>)}
        </select>
        <label className="inline-flex items-center gap-2 text-[13px] text-gray-700">
          <input type="checkbox" role="switch" className="h-4 w-4 accent-accent" checked={campaign.active} onChange={e => update(campaign.id, { active: e.target.checked })} />Ativa
        </label>
        <button type="button" className={softButton} onClick={() => setEditing(campaign.id)}>{campaign.metrics.length} métricas<ChevronRight size={15} /></button>
        {metricsMismatch(campaign.metrics, campaign.objective) && <button type="button" className="basis-full text-left text-[13px] font-medium text-amber-700 hover:opacity-80" onClick={() => update(campaign.id, { metrics: retargetMetrics(campaign.metrics, campaign.objective, withSales) })}>
          As métricas não combinam com o objetivo {objectiveLabel(campaign.objective)}. Ajustar automaticamente
        </button>}
        <button type="button" className={`${quietButton} text-red-700`} aria-label={`Excluir ${campaign.name}`} onClick={() => { if (window.confirm(`Excluir a campanha “${campaign.name}”? O histórico dela deixa de aparecer.`)) setCampaigns(list => list.filter(item => item.id !== campaign.id)); }}><Trash2 size={15} /></button>
        {!campaign.active && <Dot tone="muted">Pausada</Dot>}
      </li>)}
    </ul>}
    <div className="rounded-2xl bg-gray-50 p-4">
      <p className="mb-3 text-sm font-medium text-gray-900">Nova campanha</p>
      <div className="flex flex-wrap gap-2">
        <input aria-label="Nome da nova campanha" className={`${fieldClass} min-w-[12rem] flex-1`} maxLength={60} placeholder="Ex.: Grupo VIP de dezembro" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
        <select aria-label="Objetivo da nova campanha" className={`${fieldClass} w-auto`} value={draft.objective} onChange={e => setDraft({ ...draft, objective: e.target.value })}>
          {OBJECTIVES.map(objective => <option key={objective.value} value={objective.value}>{objective.label}</option>)}
        </select>
        <button type="button" className={softButton} disabled={!draft.name.trim()} onClick={() => {
          setCampaigns(list => [...list, { id: newId(), name: draft.name.trim(), objective: draft.objective, active: true, metrics: presetMetrics(draft.objective, withSales) }]);
          setDraft({ name: "", objective: draft.objective });
        }}><Plus size={15} />Adicionar</button>
      </div>
      <p className="mt-2 text-xs text-gray-500">As métricas sugeridas para o objetivo entram automaticamente. Você ajusta depois.</p>
    </div>
    <ErrorNotice error={error} />
    <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
      <button type="button" className={quietButton} disabled={saving} onClick={onCancel}>Cancelar</button>
      <button type="button" className={solidButton} disabled={saving} onClick={() => void save()}>{saving ? "Salvando…" : "Salvar campanhas"}</button>
    </div>
  </div>;
}
