"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, CalendarCheck, Copy, MessageCircle, Pencil, Plus, Settings2, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { addDaysToKey } from "@/lib/dates";
import { apiJson, buttonClass, fieldClass, primaryClass, ErrorNotice, Field } from "@/components/workflows/controls";
import {
  CATALOG_BY_KIND, INACTIVE_REASONS, OBJECTIVES, RENEWAL_REASONS, TRAFFIC_STATUSES,
  currentSlot, parseLocaleNumber, slotLabel, weekday, type MetricDefinition,
} from "@/lib/traffic/metrics";
import { LEVELS, analyzeEntry, effectiveValues, formatMetric, renewalMessage, weeklyMessage, whatsappLink } from "@/lib/traffic/analysis";
import { MetricTableEditor } from "./metric-table-editor";
import { OperationFieldsPanel } from "./operation-fields";
import { Card, Pill, copyText, toneClasses, type CareDetail, type TrafficEntry, type TrafficProfile } from "./shared";

const gradeClass = ["text-red-700", "text-amber-700", "text-emerald-700"];
const gradeLabel = ["Ruim", "Atenção", "Bom"];

function CopyBox({ text, onChange, phone }: { text: string; onChange: (value: string) => void; phone?: string | null }) {
  const [copied, setCopied] = useState("");
  const wa = whatsappLink(phone, text);
  return <div className="space-y-3">
    <textarea aria-label="Mensagem" className={`${fieldClass} min-h-[260px] font-[inherit]`} value={text} onChange={e => onChange(e.target.value)} />
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={`${primaryClass} inline-flex items-center gap-2`} onClick={async () => setCopied(await copyText(text) ? "Mensagem copiada." : "Não foi possível copiar. Selecione o texto e copie manualmente.")}><Copy size={16} />Copiar mensagem</button>
      {wa && <a href={wa} target="_blank" rel="noreferrer" className={`${buttonClass} inline-flex items-center gap-2`}><MessageCircle size={16} />Abrir no WhatsApp</a>}
      {copied && <span role="status" className="text-sm text-emerald-800">{copied}</span>}
    </div>
  </div>;
}

export function TrafficSection({ detail, editable, users, onProfile, onEntries, onOperation }: {
  detail: CareDetail; editable: boolean; users: { id: string; name: string }[];
  onProfile: (profile: TrafficProfile) => void; onEntries: (entries: TrafficEntry[]) => void; onOperation: CareDetailOperationSetter;
}) {
  const { client, profile, entries, today } = detail;
  const [draft, setDraft] = useState(profile);
  const [savingProfile, setSavingProfile] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [editingTable, setEditingTable] = useState(false);
  const [entryForm, setEntryForm] = useState<{ slotDate: string; values: Record<string, string>; notes: string } | null>(null);
  const [savingEntry, setSavingEntry] = useState(false), [entryError, setEntryError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [renewal, setRenewal] = useState(() => renewalMessage(client.name, profile.inactiveReason));
  const dirty = JSON.stringify({ ...draft, metrics: null, version: null }) !== JSON.stringify({ ...profile, metrics: null, version: null });
  const metrics = profile.metrics;
  const isFriday = weekday(today) === 5;
  const renewalNeeded = profile.status === "inativo" && RENEWAL_REASONS.has(profile.inactiveReason);

  const sorted = entries; // newest first
  const byDate = useMemo(() => new Map(sorted.map(entry => [entry.slotDate, entry])), [sorted]);
  const previousOf = (slotDate: string) => sorted.find(entry => entry.slotDate < slotDate) || null;
  const focus = (selected && byDate.get(selected)) || sorted[0] || null;
  const analysis = focus && metrics.length ? analyzeEntry(metrics, focus.values, profile.objective, previousOf(focus.slotDate)?.values) : null;

  async function saveProfile(next: TrafficProfile, success: string) {
    setSavingProfile(true); setError(""); setNotice("");
    try {
      const saved = await apiJson(`/api/clients/care/${client.id}`, "PATCH", { action: "profile", version: profile.version, profile: next });
      onProfile(saved); setDraft(saved); setNotice(success);
      if (saved.inactiveReason) setRenewal(renewalMessage(client.name, saved.inactiveReason));
      return saved;
    } catch (failure) { setError((failure as Error).message); throw failure; }
    finally { setSavingProfile(false); }
  }

  function openEntry(slotDate?: string) {
    const date = slotDate || detail.pending[0] || currentSlot(today);
    const existing = byDate.get(date);
    setEntryError("");
    setEntryForm({ slotDate: date, notes: existing?.notes || "", values: Object.fromEntries(metrics.map(metric => [metric.id, existing?.values[metric.id] !== undefined ? String(existing.values[metric.id]).replace(".", ",") : ""])) });
  }

  async function saveEntry() {
    if (!entryForm) return;
    const values: Record<string, number> = {};
    for (const metric of metrics) {
      const parsed = parseLocaleNumber(entryForm.values[metric.id] || "");
      if (parsed === null) continue;
      if (Number.isNaN(parsed) || parsed < 0) { setEntryError(`Valor inválido em “${metric.label}”.`); return; }
      values[metric.id] = parsed;
    }
    setSavingEntry(true); setEntryError("");
    try {
      const saved: TrafficEntry = await apiJson(`/api/clients/care/${client.id}`, "PATCH", { action: "entry", slotDate: entryForm.slotDate, values, notes: entryForm.notes });
      onEntries([saved, ...entries.filter(entry => entry.slotDate !== saved.slotDate)].sort((a, b) => b.slotDate.localeCompare(a.slotDate)));
      setSelected(saved.slotDate); setEntryForm(null); setNotice(`Métricas de ${slotLabel(saved.slotDate)} salvas.`);
    } catch (failure) { setEntryError((failure as Error).message); }
    finally { setSavingEntry(false); }
  }

  async function deleteEntry(slotDate: string) {
    if (!window.confirm(`Apagar as métricas de ${slotLabel(slotDate)}?`)) return;
    try {
      await apiJson(`/api/clients/care/${client.id}`, "PATCH", { action: "delete-entry", slotDate });
      onEntries(entries.filter(entry => entry.slotDate !== slotDate)); setEntryForm(null);
    } catch (failure) { setEntryError((failure as Error).message); }
  }

  function openWeeklyMessage() {
    const base = sorted.find(entry => weekday(entry.slotDate) === 5) || sorted[0];
    if (!base) return;
    const lastWeek = byDate.get(addDaysToKey(base.slotDate, -7)) || previousOf(base.slotDate);
    setMessage(weeklyMessage({ clientName: client.name, metrics, entry: base.values, previous: lastWeek?.values, objective: profile.objective, periodLabel: `semana até ${base.slotDate.slice(8, 10)}/${base.slotDate.slice(5, 7)}` }));
  }

  // Recent Tuesdays/Fridays available in the fill form (pending first).
  const slotOptions = useMemo(() => {
    const list: string[] = []; let slot = currentSlot(today);
    for (let i = 0; i < 10; i++) { list.push(slot); slot = weekday(slot) === 5 ? addDaysToKey(slot, -3) : addDaysToKey(slot, -4); }
    return list;
  }, [today]);

  return <div className="space-y-5">
    {/* Alerts */}
    {renewalNeeded && <div className={`rounded-2xl border p-4 ${toneClasses.bad}`} role="alert">
      <div className="flex items-start gap-3"><AlertTriangle className="mt-0.5 shrink-0" size={18} />
        <div className="min-w-0 flex-1 space-y-3">
          <div><p className="font-semibold">Anúncios parados: {INACTIVE_REASONS.find(reason => reason.value === profile.inactiveReason)?.label.toLowerCase()}</p>
            <p className="text-sm">Avise o cliente para renovar o pagamento. A mensagem abaixo já está pronta. Revise, copie e envie.</p></div>
          <CopyBox text={renewal} onChange={setRenewal} phone={client.phone} />
        </div>
      </div>
    </div>}
    {profile.status === "ativo" && detail.pending.length > 0 && <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${toneClasses.warn}`} role="status">
      <p className="text-sm"><strong>Métricas pendentes:</strong> {detail.pending.map(slot => `${slotLabel(slot)}${slot < today ? " (atrasada)" : ""}`).join(", ")}. O preenchimento é obrigatório às terças e sextas.</p>
      {editable && metrics.length > 0 && <button type="button" className={primaryClass} onClick={() => openEntry(detail.pending[0])}>Preencher agora</button>}
    </div>}
    {profile.status === "ativo" && isFriday && sorted[0]?.slotDate === today && <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${toneClasses.info}`}>
      <p className="text-sm"><strong>Hoje é sexta:</strong> envie ao cliente o resumo da semana.</p>
      <button type="button" className={`${buttonClass} inline-flex items-center gap-2`} onClick={openWeeklyMessage}><MessageCircle size={16} />Gerar mensagem</button>
    </div>}
    <ErrorNotice error={error} />
    {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}

    <div className="grid gap-5 xl:grid-cols-2">
      <Card title="Status do tráfego" description="Se não estiver ativo, informe o motivo.">
        <fieldset disabled={!editable || savingProfile} className="grid gap-4 sm:grid-cols-2">
          <Field label="Tráfego"><select className={fieldClass} value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value, inactiveReason: e.target.value === "inativo" ? draft.inactiveReason : "" })}>
            <option value="">Não informado</option>{TRAFFIC_STATUSES.map(status => <option key={status.value} value={status.value}>{status.label}</option>)}
          </select></Field>
          {draft.status === "inativo" ? <Field label="Motivo"><select className={fieldClass} value={draft.inactiveReason} onChange={e => setDraft({ ...draft, inactiveReason: e.target.value })}>
            <option value="">Selecione…</option>{INACTIVE_REASONS.map(reason => <option key={reason.value} value={reason.value}>{reason.label}</option>)}
          </select></Field> : <Field label="Objetivo da campanha"><select className={fieldClass} value={draft.objective} onChange={e => setDraft({ ...draft, objective: e.target.value })}>
            <option value="">Não informado</option>{OBJECTIVES.map(objective => <option key={objective.value} value={objective.value}>{objective.label}</option>)}
          </select></Field>}
          {draft.status === "inativo" && <>
            <div className="sm:col-span-2"><Field label="Detalhe do motivo (opcional)"><input className={fieldClass} maxLength={500} value={draft.inactiveNote} onChange={e => setDraft({ ...draft, inactiveNote: e.target.value })} /></Field></div>
            <Field label="Objetivo da campanha"><select className={fieldClass} value={draft.objective} onChange={e => setDraft({ ...draft, objective: e.target.value })}>
              <option value="">Não informado</option>{OBJECTIVES.map(objective => <option key={objective.value} value={objective.value}>{objective.label}</option>)}
            </select></Field>
          </>}
          <Field label="Responsável pelo tráfego"><select className={fieldClass} value={draft.ownerId || ""} onChange={e => setDraft({ ...draft, ownerId: e.target.value || null })}>
            <option value="">Administradores</option>{users.map(user => <option key={user.id} value={user.id}>{user.name}</option>)}
          </select></Field>
          <label className="flex items-center gap-2 text-sm text-gray-800 sm:col-span-2"><input type="checkbox" className="h-4 w-4 accent-accent" checked={draft.hasConversionReport} onChange={e => setDraft({ ...draft, hasConversionReport: e.target.checked })} />O cliente envia relatório de conversões / vendas</label>
          <div className="sm:col-span-2"><Field label="Anotações do tráfego"><textarea className={`${fieldClass} min-h-20`} maxLength={4000} value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} placeholder="Público, oferta, criativos em teste, combinados com o cliente…" /></Field></div>
        </fieldset>
        {editable && <div className="mt-4 flex items-center justify-end gap-2">
          {dirty && <button type="button" className={buttonClass} disabled={savingProfile} onClick={() => setDraft(profile)}>Descartar</button>}
          <button type="button" className={primaryClass} disabled={!dirty || savingProfile} onClick={() => void saveProfile({ ...draft, metrics: profile.metrics }, "Status do tráfego salvo.").catch(() => {})}>{savingProfile ? "Salvando…" : "Salvar status"}</button>
        </div>}
        {profile.statusSince && <p className="mt-3 text-xs text-gray-500">Status desde {profile.statusSince.split("-").reverse().join("/")}.</p>}
      </Card>
      <Card title="Verba e conta de anúncios" description="Mesmos dados da conferência de tráfego, com histórico preservado.">
        <OperationFieldsPanel group="traffic" clientId={client.id} clientName={client.name} operation={detail.operations} editable={editable} onSaved={onOperation} />
      </Card>
    </div>

    <Card title="Métricas do Facebook" description={metrics.length ? "Uma linha por terça e sexta. Os valores em cinza foram calculados automaticamente." : "Monte a tabela deste cliente: cada cliente acompanha as métricas que fazem sentido para ele."}
      actions={<>
        {editable && <button type="button" className={`${buttonClass} inline-flex items-center gap-2`} onClick={() => setEditingTable(true)}><Settings2 size={16} />{metrics.length ? "Editar tabela" : "Montar tabela"}</button>}
        {metrics.length > 0 && sorted.length > 0 && <button type="button" className={`${buttonClass} inline-flex items-center gap-2`} onClick={openWeeklyMessage}><MessageCircle size={16} />Mensagem de sexta</button>}
        {editable && metrics.length > 0 && <button type="button" className={`${primaryClass} inline-flex items-center gap-2`} onClick={() => openEntry()}><Plus size={16} />Preencher métricas</button>}
      </>}>
      {!metrics.length ? <p className="rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-600">Nenhuma métrica configurada.{editable && " Clique em “Montar tabela” para começar."}</p>
        : !sorted.length ? <p className="rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-600">Nenhuma medição registrada ainda.</p>
        : <div className="overflow-x-auto rounded-xl border border-gray-200">
          <table className="w-full border-separate border-spacing-0 text-left text-sm">
            <thead className="bg-gray-50 text-xs text-gray-600"><tr>
              <th scope="col" className="sticky left-0 z-10 border-b border-gray-200 bg-gray-50 px-3 py-2">Data</th>
              <th scope="col" className="border-b border-gray-200 px-3 py-2">Qualidade</th>
              {metrics.map(metric => <th key={metric.id} scope="col" className="whitespace-nowrap border-b border-gray-200 px-3 py-2" title={metric.target !== null ? `Meta: ${formatMetric(metric.target, metric.unit)}` : undefined}>{metric.label}{metric.target !== null && <span className="ml-1 text-gray-400">◎</span>}</th>)}
              <th scope="col" className="border-b border-gray-200 px-3 py-2"><span className="sr-only">Ações</span></th>
            </tr></thead>
            <tbody>{sorted.map(entry => {
              const values = effectiveValues(metrics, entry.values);
              const result = analyzeEntry(metrics, entry.values, profile.objective, previousOf(entry.slotDate)?.values);
              const active = focus?.slotDate === entry.slotDate;
              return <tr key={entry.slotDate} className={`cursor-pointer ${active ? "bg-accent/5" : "hover:bg-gray-50"}`} onClick={() => setSelected(entry.slotDate)}>
                <th scope="row" className={`sticky left-0 z-10 whitespace-nowrap border-b border-gray-100 px-3 py-2 font-medium ${active ? "bg-orange-50" : "bg-white"}`}>
                  <button type="button" className="text-left hover:underline" onClick={() => setSelected(entry.slotDate)} aria-pressed={active}>{slotLabel(entry.slotDate)}</button>
                  {entry.notes && <p className="max-w-[12rem] truncate text-xs font-normal text-gray-500" title={entry.notes}>{entry.notes}</p>}
                </th>
                <td className="border-b border-gray-100 px-3 py-2">{result.level ? <Pill tone={LEVELS[result.level].tone}>{result.score} · {LEVELS[result.level].label}</Pill> : <Pill tone="muted">—</Pill>}</td>
                {metrics.map(metric => {
                  const typed = entry.values[metric.id];
                  const value = metric.kind === "custom" ? typed : values[metric.kind];
                  return <td key={metric.id} className={`whitespace-nowrap border-b border-gray-100 px-3 py-2 tabular-nums ${typed === undefined && value !== undefined ? "italic text-gray-500" : ""}`}>{value === undefined ? "—" : formatMetric(value, metric.unit)}</td>;
                })}
                <td className="whitespace-nowrap border-b border-gray-100 px-3 py-2">{editable && <button type="button" className="rounded p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900" aria-label={`Editar ${slotLabel(entry.slotDate)}`} onClick={event => { event.stopPropagation(); openEntry(entry.slotDate); }}><Pencil size={15} /></button>}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
    </Card>

    {analysis && focus && <Card title={`Análise — ${slotLabel(focus.slotDate)}`} description="Nota de 0 a 100 calculada a partir das métricas preenchidas, comparadas com as metas do cliente ou com referências de mercado.">
      <div className="grid gap-5 lg:grid-cols-[16rem_1fr]">
        <div className="space-y-3">
          <div className={`rounded-2xl border p-5 text-center ${analysis.level ? toneClasses[LEVELS[analysis.level].tone] : "border-gray-200 bg-gray-50"}`}>
            <p className="text-xs font-medium uppercase tracking-wide opacity-80">Qualidade do tráfego</p>
            <p className="mt-1 text-5xl font-bold tabular-nums">{analysis.score ?? "—"}</p>
            <p className="mt-1 text-sm font-semibold">{analysis.level ? LEVELS[analysis.level].label : "Dados insuficientes"}</p>
          </div>
          {!!analysis.signals.length && <ul className="space-y-1.5 text-sm">{analysis.signals.map(signal => <li key={signal.kind} className="flex items-baseline justify-between gap-2 border-b border-gray-100 pb-1.5">
            <span className="text-gray-700">{signal.label}<span className="block text-xs text-gray-500">{signal.reference}</span></span>
            <span className={`whitespace-nowrap font-semibold ${gradeClass[signal.grade]}`}>{gradeLabel[signal.grade]}</span>
          </li>)}</ul>}
        </div>
        <div className="space-y-3">
          {analysis.insights.map((insight, index) => <div key={index} className={`rounded-xl border p-4 ${toneClasses[insight.tone]}`}>
            <p className="font-semibold">{insight.title}</p><p className="mt-1 text-sm leading-relaxed">{insight.detail}</p>
          </div>)}
          {!profile.hasConversionReport && <p className="text-xs text-gray-500">Este cliente não envia relatório de conversões: a análise considera até as conversas/leads gerados.</p>}
        </div>
      </div>
    </Card>}

    <Modal open={editingTable} onClose={() => setEditingTable(false)} title={`Tabela de métricas — ${client.name}`} size="xl">
      {editingTable && <MetricTableEditor initial={metrics} objective={profile.objective || draft.objective} withSales={profile.hasConversionReport}
        onCancel={() => setEditingTable(false)}
        onSave={async next => { await saveProfile({ ...profile, metrics: next }, "Tabela de métricas salva."); setEditingTable(false); }} />}
    </Modal>

    <Modal open={!!entryForm} onClose={() => { if (!savingEntry) setEntryForm(null); }} title="Preencher métricas" size="xl">
      {entryForm && <div className="space-y-4">
        <Field label="Data da medição"><select className={fieldClass} value={entryForm.slotDate} onChange={e => { const date = e.target.value; const existing = byDate.get(date); setEntryForm({ slotDate: date, notes: existing?.notes || "", values: Object.fromEntries(metrics.map(metric => [metric.id, existing?.values[metric.id] !== undefined ? String(existing.values[metric.id]).replace(".", ",") : ""])) }); }}>
          {slotOptions.map(slot => <option key={slot} value={slot}>{slotLabel(slot)}{byDate.has(slot) ? " · preenchida" : detail.pending.includes(slot) ? " · pendente" : ""}</option>)}
        </select></Field>
        <p className="text-xs text-gray-500"><CalendarCheck size={12} className="mr-1 inline" />Use os números acumulados do período desde a última medição. Deixe em branco o que não tiver; as métricas automáticas são calculadas sozinhas.</p>
        <EntryInputs metrics={metrics} values={entryForm.values} onChange={values => setEntryForm({ ...entryForm, values })} />
        <Field label="Observação da medição (opcional)"><textarea className={`${fieldClass} min-h-16`} maxLength={2000} value={entryForm.notes} onChange={e => setEntryForm({ ...entryForm, notes: e.target.value })} placeholder="Ex.: troquei o criativo, cliente demorou a responder…" /></Field>
        <ErrorNotice error={entryError} />
        <div className="flex flex-wrap justify-between gap-2 border-t border-gray-100 pt-4">
          <div>{byDate.has(entryForm.slotDate) && <button type="button" className={`${buttonClass} inline-flex items-center gap-2 text-red-700`} disabled={savingEntry} onClick={() => void deleteEntry(entryForm.slotDate)}><Trash2 size={15} />Apagar medição</button>}</div>
          <div className="flex gap-2"><button type="button" className={buttonClass} disabled={savingEntry} onClick={() => setEntryForm(null)}>Cancelar</button>
            <button type="button" className={primaryClass} disabled={savingEntry} onClick={() => void saveEntry()}>{savingEntry ? "Salvando…" : "Salvar métricas"}</button></div>
        </div>
      </div>}
    </Modal>

    <Modal open={message !== null} onClose={() => setMessage(null)} title="Mensagem de sexta para o cliente" size="lg">
      {message !== null && <div className="space-y-3">
        <p className="text-sm text-gray-600">Gerada a partir da última sexta preenchida, comparando com a semana anterior. Revise, ajuste e copie para enviar.</p>
        <CopyBox text={message} onChange={setMessage} phone={client.phone} />
      </div>}
    </Modal>
  </div>;
}

type CareDetailOperationSetter = (operation: NonNullable<CareDetail["operations"]>) => void;

function EntryInputs({ metrics, values, onChange }: { metrics: MetricDefinition[]; values: Record<string, string>; onChange: (values: Record<string, string>) => void }) {
  const typed: Record<string, number> = {};
  for (const metric of metrics) { const parsed = parseLocaleNumber(values[metric.id] || ""); if (parsed !== null && !Number.isNaN(parsed)) typed[metric.id] = parsed; }
  const computed = effectiveValues(metrics, typed);
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{metrics.map(metric => {
    const catalog = CATALOG_BY_KIND.get(metric.kind);
    const auto = catalog?.derived && !values[metric.id] && computed[metric.kind] !== undefined ? formatMetric(computed[metric.kind], metric.unit) : "";
    const suffix = metric.unit === "currency" ? "R$" : metric.unit === "percent" ? "%" : "";
    return <label key={metric.id} className="block space-y-1 text-sm font-medium text-gray-700">
      <span className="flex items-center justify-between gap-2">{metric.label}{catalog?.derived && <span className="text-[11px] font-normal text-gray-500">automática</span>}</span>
      <span className="relative block">
        {suffix && <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs text-gray-500">{suffix}</span>}
        <input inputMode="decimal" className={`${fieldClass} ${suffix ? "pl-9" : ""}`} value={values[metric.id] || ""} placeholder={auto ? `= ${auto}` : ""} onChange={e => onChange({ ...values, [metric.id]: e.target.value })} />
      </span>
      {catalog?.hint && !catalog.derived && <span className="block text-[11px] font-normal text-gray-500">{catalog.hint}</span>}
    </label>;
  })}</div>;
}
