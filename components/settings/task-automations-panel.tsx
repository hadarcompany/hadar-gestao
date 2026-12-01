"use client";
import { useEffect, useRef, useState } from "react";
import { useLabels } from "@/contexts/labels-context";
import { MultiSelect } from "@/components/ui/multi-select";
import { Modal } from "@/components/ui/modal";
import { LabelChip, LabelPicker } from "@/components/tasks/label-picker";
import { apiJson, buttonClass, primaryClass, fieldClass, ErrorNotice } from "@/components/workflows/controls";
import { lookupJson } from "@/lib/lookup-client";
interface Rule { labelId: string; enabled: boolean; userIds: string[] }
export function TaskAutomationsPanel() {
  const { labels } = useLabels();
  const savedNotice = useRef<HTMLParagraphElement>(null);
  const [users, setUsers] = useState<{ id: string; name: string }[]>([]), [rules, setRules] = useState<Rule[]>([]), [draft, setDraft] = useState<Rule>({ labelId: "", enabled: true, userIds: [] }), [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [error, setError] = useState(""), [saved, setSaved] = useState(false), [manage, setManage] = useState(false);
  useEffect(() => { let alive = true; Promise.all([apiJson("/api/task-automations"), lookupJson("/api/users")]).then(([data, people]) => { if (alive) { setRules(data); setUsers(people); } }).catch(() => { if (alive) setError("Não foi possível carregar as regras. Atualize a página para tentar novamente."); }).finally(() => { if (alive) setLoading(false); }); return () => { alive = false; }; }, []);
  useEffect(() => { if (saved) savedNotice.current?.scrollIntoView({ block: "center", behavior: "auto" }); }, [saved]);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setSaving(true); setError(""); setSaved(false);
    try { const result = await apiJson("/api/task-automations", "PUT", draft); setRules(previous => [...previous.filter(rule => rule.labelId !== result.labelId), result]); setSaved(true); }
    catch (error) { setError((error as Error).message); } finally { setSaving(false); }
  }
  return <div className="space-y-6 pb-20 md:pb-0"><header className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold text-gray-900">Etiquetas e automações</h2><p className="mt-1 max-w-2xl text-sm text-gray-500">Defina quem recebe a tarefa quando uma etiqueta for adicionada.</p></div><button type="button" className={buttonClass} onClick={() => setManage(true)}>Gerenciar etiquetas</button></header><ErrorNotice error={error} />{saved && <p ref={savedNotice} role="status" className="text-sm text-emerald-700">Regra salva. Ela será aplicada quando essa etiqueta for adicionada a uma tarefa.</p>}
    <form onSubmit={save} className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 sm:p-5"><h3 className="text-sm font-semibold">Configurar transferência por etiqueta</h3><label className="block text-sm font-medium">Quando adicionar a etiqueta<select required disabled={loading || saving} className={`${fieldClass} mt-1`} value={draft.labelId} onChange={e => { const existing = rules.find(rule => rule.labelId === e.target.value); setDraft(existing || { labelId: e.target.value, enabled: true, userIds: [] }); setSaved(false); }}><option value="">Selecione uma etiqueta</option>{labels.map(label => <option key={label.id} value={label.id}>{label.name}</option>)}</select></label>
      <MultiSelect disabled={loading || saving} label="Transferir para" options={users.map(user => ({ value: user.id, label: user.name }))} value={draft.userIds} onChange={userIds => { setDraft(previous => ({ ...previous, userIds })); setSaved(false); }} placeholder="Selecione os responsáveis" />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.enabled} disabled={saving} onChange={e => { setDraft(previous => ({ ...previous, enabled: e.target.checked })); setSaved(false); }} />Regra ativa</label>
      <p className="max-w-2xl text-xs leading-relaxed text-gray-500">Ao adicionar a etiqueta, os responsáveis atuais são substituídos pelos escolhidos. Se várias etiquetas com regras forem adicionadas juntas, a tarefa vai para todos os responsáveis dessas regras. Remover uma etiqueta não desfaz a transferência. Alterar uma regra não muda tarefas antigas.</p>
      <button className={primaryClass} disabled={loading || saving || !draft.labelId}>{saving ? "Salvando…" : "Salvar regra"}</button>
    </form>
    <section><h3 className="mb-3 text-sm font-semibold">Regras configuradas</h3>{loading ? <p role="status" className="text-sm text-gray-500">Carregando regras…</p> : !rules.some(rule => labels.some(label => label.id === rule.labelId)) ? <p className="text-sm text-gray-500">Nenhuma regra configurada. Escolha uma etiqueta e os responsáveis acima.</p> : <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">{rules.map(rule => { const label = labels.find(label => label.id === rule.labelId); return label ? <li key={rule.labelId} className="flex flex-wrap items-center justify-between gap-3 p-4"><div className="min-w-0 space-y-1"><LabelChip name={label.name} color={label.color} /><p className="break-words text-sm text-gray-700">{rule.userIds.map(id => users.find(user => user.id === id)?.name || "Pessoa removida").join(", ")}</p><p className="text-xs text-gray-500">{rule.enabled ? "Ativa" : "Pausada"}</p></div><button type="button" disabled={saving} className={buttonClass} onClick={() => { setDraft(rule); setSaved(false); window.scrollTo({ top: 0, behavior: "auto" }); }}>Editar regra</button></li> : null; })}</ul>}</section>
    <Modal open={manage} onClose={() => setManage(false)} title="Gerenciar etiquetas" size="md"><LabelPicker selected={[]} onChange={() => {}} manageOnly /></Modal>
  </div>;
}
