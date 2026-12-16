"use client";

import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, CalendarClock, Copy, CreditCard, Layers, MessageCircle, MoonStar, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { addDaysToKey } from "@/lib/dates";
import { apiJson, fieldClass, ErrorNotice, Field } from "@/components/workflows/controls";
import {
  CATALOG_BY_KIND, INACTIVE_REASONS, RENEWAL_REASONS, currentSlot, metricsMismatch, objectiveLabel, parseLocaleNumber, slotLabel, weekday,
  type Campaign, type CampaignValues, type MetricDefinition,
} from "@/lib/traffic/metrics";
import { LEVELS, analyzeCampaigns, effectiveValues, formatMetric, headlineKinds, renewalMessage, weeklyMessage, whatsappLink, type Analysis } from "@/lib/traffic/analysis";
import { CampaignManager } from "./campaign-manager";
import { OperationFieldsPanel } from "./operation-fields";
import {
  Disclosure, Dot, Notice, Panel, ScoreRing, Sparkline, copyText, heading, label, quietButton, scoreTone, softButton, solidButton, toneDot,
  type CareDetail, type TrafficEntry, type TrafficProfile,
} from "./shared";

type OperationSetter = (operation: NonNullable<CareDetail["operations"]>) => void;
const shortDate = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}`;

function CopyBox({ text, onChange, phone }: { text: string; onChange: (value: string) => void; phone?: string | null }) {
  const [copied, setCopied] = useState("");
  const wa = whatsappLink(phone, text);
  return <div className="space-y-3">
    <textarea aria-label="Mensagem" className={`${fieldClass} min-h-[240px] rounded-2xl leading-6`} value={text} onChange={e => onChange(e.target.value)} />
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={solidButton} onClick={async () => setCopied(await copyText(text) ? "Copiada" : "Não foi possível copiar. Selecione e copie manualmente.")}><Copy size={15} />Copiar</button>
      {wa && <a href={wa} target="_blank" rel="noreferrer" className={softButton}><MessageCircle size={15} />Abrir no WhatsApp</a>}
      {copied && <span role="status" className="text-[13px] text-emerald-700">{copied}</span>}
    </div>
  </div>;
}

/** Status, reason and owner — the only traffic content shown while traffic is inactive. */
function StatusForm({ profile, users, editable, onSave }: { profile: TrafficProfile; users: { id: string; name: string }[]; editable: boolean; onSave: (next: TrafficProfile) => Promise<unknown> }) {
  const [draft, setDraft] = useState(profile);
  const [saving, setSaving] = useState(false), [error, setError] = useState("");
  const dirty = ["status", "inactiveReason", "inactiveNote", "ownerId", "notes", "hasConversionReport"].some(key => draft[key as keyof TrafficProfile] !== profile[key as keyof TrafficProfile]);
  async function save() {
    setSaving(true); setError("");
    try { await onSave({ ...draft, campaigns: profile.campaigns }); }
    catch (failure) { setError((failure as Error).message); }
    finally { setSaving(false); }
  }
  return <fieldset disabled={!editable || saving} className="space-y-4">
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Tráfego"><select className={fieldClass} value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value, inactiveReason: e.target.value === "inativo" ? draft.inactiveReason : "" })}>
        <option value="">Não informado</option><option value="ativo">Ativo</option><option value="inativo">Inativo</option>
      </select></Field>
      {draft.status === "inativo" && <Field label="Motivo"><select className={fieldClass} value={draft.inactiveReason} onChange={e => setDraft({ ...draft, inactiveReason: e.target.value })}>
        <option value="">Selecione…</option>{INACTIVE_REASONS.map(reason => <option key={reason.value} value={reason.value}>{reason.label}</option>)}
      </select></Field>}
      {draft.status !== "inativo" && <Field label="Responsável"><select className={fieldClass} value={draft.ownerId || ""} onChange={e => setDraft({ ...draft, ownerId: e.target.value || null })}>
        <option value="">Administradores</option>{users.map(user => <option key={user.id} value={user.id}>{user.name}</option>)}
      </select></Field>}
    </div>
    {draft.status === "inativo" && <Field label="Detalhe (opcional)"><input className={fieldClass} maxLength={500} value={draft.inactiveNote} onChange={e => setDraft({ ...draft, inactiveNote: e.target.value })} /></Field>}
    {draft.status === "ativo" && <>
      <label className="flex items-center gap-2 text-[13px] text-gray-700"><input type="checkbox" className="h-4 w-4 accent-accent" checked={draft.hasConversionReport} onChange={e => setDraft({ ...draft, hasConversionReport: e.target.checked })} />O cliente envia relatório de vendas</label>
      <Field label="Anotações"><textarea className={`${fieldClass} min-h-20`} maxLength={4000} value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} placeholder="Público, oferta, criativos em teste, combinados…" /></Field>
    </>}
    <ErrorNotice error={error} />
    {editable && dirty && <div className="flex justify-end gap-2">
      <button type="button" className={quietButton} onClick={() => setDraft(profile)}>Descartar</button>
      <button type="button" className={solidButton} onClick={() => void save()}>{saving ? "Salvando…" : "Salvar"}</button>
    </div>}
  </fieldset>;
}

function Delta({ current, previous, direction }: { current?: number; previous?: number; direction: "higher" | "lower" | "neutral" }) {
  if (current === undefined || !previous) return null;
  const change = (current - previous) / previous;
  if (Math.abs(change) < 0.03) return <span className="text-[11px] font-medium text-gray-400">estável</span>;
  const good = direction === "neutral" ? null : direction === "higher" ? change > 0 : change < 0;
  const Icon = change > 0 ? ArrowUpRight : ArrowDownRight;
  return <span className={`inline-flex items-center text-[11px] font-semibold tabular-nums ${good === null ? "text-gray-500" : good ? "text-emerald-700" : "text-red-700"}`}><Icon size={12} />{Math.abs(Math.round(change * 100))}%</span>;
}

function CampaignCard({ campaign, entries, onEdit }: { campaign: Campaign; entries: TrafficEntry[]; onEdit?: () => void }) {
  const withValues = entries.filter(entry => entry.values[campaign.id]);
  const latest = withValues[0], previous = withValues[1];
  const analysis: Analysis | null = latest ? analyzeCampaigns([campaign], latest.values, previous?.values).campaigns[0]?.analysis ?? null : null;
  const now = latest ? effectiveValues(campaign.metrics, latest.values[campaign.id], campaign.objective) : {};
  const before = previous ? effectiveValues(campaign.metrics, previous.values[campaign.id], campaign.objective) : {};
  const shown = headlineKinds(campaign.objective).filter(kind => now[kind] !== undefined).slice(0, 4);
  const insight = analysis?.insights[0];
  const history = withValues.slice(0, 8).map(entry => analyzeCampaigns([campaign], entry.values).score).reverse();
  return <article className="flex flex-col rounded-[18px] border border-gray-200/70 bg-white p-5">
    <header className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <h4 className={`truncate text-base font-semibold text-gray-900 ${heading}`}>{campaign.name}</h4>
        <div className="mt-1 flex items-center gap-2">{objectiveLabel(campaign.objective).toLocaleLowerCase("pt-BR") !== campaign.name.trim().toLocaleLowerCase("pt-BR") && <Dot tone="info">{objectiveLabel(campaign.objective)}</Dot>}{latest && <span className="text-xs text-gray-400">{slotLabel(latest.slotDate)}</span>}</div>
      </div>
      <Sparkline values={history} width={64} height={28} tone={scoreTone(analysis?.score)} />
      <ScoreRing score={analysis?.score ?? null} size={46} />
    </header>
    {metricsMismatch(campaign.metrics, campaign.objective) && <p className="mt-4 text-[13px] text-amber-700">
      As métricas desta campanha não combinam com o objetivo {objectiveLabel(campaign.objective)}.{onEdit && <> <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={onEdit}>Ajustar</button></>}
    </p>}
    {!latest ? <p className="mt-5 text-[13px] text-gray-500">Sem medições ainda.</p> : <>
      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4">
        {shown.map(kind => { const catalog = CATALOG_BY_KIND.get(kind)!; const metric = campaign.metrics.find(item => item.kind === kind); return <div key={kind}>
          <dt className={label}>{metric?.label || catalog.label}</dt>
          <dd className="mt-1 flex items-baseline gap-2"><span className={`text-[22px] font-semibold tabular-nums text-gray-900 ${heading}`}>{formatMetric(now[kind], catalog.unit)}</span>
            <Delta current={now[kind]} previous={before[kind]} direction={kind === "spend" ? "neutral" : catalog.direction} /></dd>
        </div>; })}
      </dl>
      {insight && <p className="mt-5 flex items-start gap-2 text-[13px] leading-5 text-gray-700"><span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${toneDot[insight.tone]}`} />{insight.title}</p>}
    </>}
    <div className="mt-auto pt-4">
      <Disclosure summary="Análise e histórico">
        {analysis && <div className="space-y-4">
          {analysis.insights.map((item, index) => <div key={index} className="flex gap-2.5"><span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${toneDot[item.tone]}`} />
            <div><p className="text-[13px] font-medium text-gray-900">{item.title}</p><p className="text-[13px] leading-5 text-gray-500">{item.detail}</p></div></div>)}
          {!!analysis.signals.length && <ul className="divide-y divide-gray-100 rounded-xl bg-gray-50 px-3">{analysis.signals.map(signal => <li key={signal.kind} className="flex items-center justify-between gap-3 py-2 text-[13px]">
            <span className="text-gray-700">{signal.label}<span className="block text-[11px] text-gray-400">{signal.reference}</span></span>
            <Dot tone={signal.grade === 2 ? "good" : signal.grade === 1 ? "warn" : "bad"}>{signal.grade === 2 ? "Bom" : signal.grade === 1 ? "Atenção" : "Ruim"}</Dot>
          </li>)}</ul>}
        </div>}
        {withValues.length > 0 && <HistoryTable campaign={campaign} entries={withValues} />}
        {onEdit && <button type="button" className={`${quietButton} mt-2 -ml-3`} onClick={onEdit}><Pencil size={14} />Editar métricas desta campanha</button>}
      </Disclosure>
    </div>
  </article>;
}

function HistoryTable({ campaign, entries }: { campaign: Campaign; entries: TrafficEntry[] }) {
  return <div className="mt-4 overflow-x-auto rounded-xl border border-gray-100">
    <table className="w-full text-left text-[13px]">
      <thead className="text-[11px] text-gray-500"><tr><th className="sticky left-0 bg-white px-3 py-2 font-medium">Data</th>{campaign.metrics.map(metric => <th key={metric.id} className="whitespace-nowrap px-3 py-2 font-medium">{metric.label}</th>)}</tr></thead>
      <tbody className="divide-y divide-gray-100">{entries.map(entry => {
        const typed = entry.values[campaign.id], values = effectiveValues(campaign.metrics, typed, campaign.objective);
        return <tr key={entry.slotDate}><th className="sticky left-0 whitespace-nowrap bg-white px-3 py-2 font-medium text-gray-700">{slotLabel(entry.slotDate)}</th>
          {campaign.metrics.map(metric => { const value = metric.kind === "custom" ? typed[metric.id] : values[metric.kind]; return <td key={metric.id} className={`whitespace-nowrap px-3 py-2 tabular-nums ${typed[metric.id] === undefined ? "text-gray-400" : "text-gray-900"}`}>{value === undefined ? "–" : formatMetric(value, metric.unit)}</td>; })}</tr>;
      })}</tbody>
    </table>
  </div>;
}

export function TrafficSection({ detail, editable, users, onProfile, onEntries, onOperation }: {
  detail: CareDetail; editable: boolean; users: { id: string; name: string }[];
  onProfile: (profile: TrafficProfile) => void; onEntries: (entries: TrafficEntry[]) => void; onOperation: OperationSetter;
}) {
  const { client, profile, entries, today } = detail;
  const [notice, setNotice] = useState("");
  const [managing, setManaging] = useState<string | boolean>(false);
  const [entryForm, setEntryForm] = useState<{ slotDate: string; values: Record<string, Record<string, string>>; notes: string } | null>(null);
  const [savingEntry, setSavingEntry] = useState(false), [entryError, setEntryError] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [renewal, setRenewal] = useState(() => renewalMessage(client.name, profile.inactiveReason));
  const active = profile.campaigns.filter(campaign => campaign.active);
  const fillable = active.filter(campaign => campaign.metrics.length);
  const byDate = useMemo(() => new Map(entries.map(entry => [entry.slotDate, entry])), [entries]);
  const latest = entries[0];
  const overall = latest ? analyzeCampaigns(profile.campaigns, latest.values, entries[1]?.values) : null;
  const history = entries.slice(0, 10).map((entry, index) => analyzeCampaigns(profile.campaigns, entry.values, entries[index + 1]?.values).score).reverse();

  async function saveProfile(next: TrafficProfile, success: string) {
    const saved = await apiJson(`/api/clients/care/${client.id}`, "PATCH", { action: "profile", version: profile.version, profile: next });
    onProfile(saved); setNotice(success);
    if (saved.inactiveReason) setRenewal(renewalMessage(client.name, saved.inactiveReason));
  }

  const formValues = (date: string) => Object.fromEntries(fillable.map(campaign => [campaign.id, Object.fromEntries(campaign.metrics.map(metric => {
    const value = byDate.get(date)?.values[campaign.id]?.[metric.id];
    return [metric.id, value === undefined ? "" : String(value).replace(".", ",")];
  }))]));
  function openEntry(slotDate?: string) {
    const date = slotDate || detail.pending[0] || currentSlot(today);
    setEntryError(""); setEntryForm({ slotDate: date, notes: byDate.get(date)?.notes || "", values: formValues(date) });
  }

  async function saveEntry() {
    if (!entryForm) return;
    const values: CampaignValues = {};
    for (const campaign of fillable) for (const metric of campaign.metrics) {
      const parsed = parseLocaleNumber(entryForm.values[campaign.id]?.[metric.id] || "");
      if (parsed === null) continue;
      if (Number.isNaN(parsed) || parsed < 0) { setEntryError(`Valor inválido em “${metric.label}” (${campaign.name}).`); return; }
      (values[campaign.id] ||= {})[metric.id] = parsed;
    }
    if (!Object.keys(values).length) { setEntryError("Preencha pelo menos uma métrica."); return; }
    setSavingEntry(true); setEntryError("");
    try {
      const saved: TrafficEntry = await apiJson(`/api/clients/care/${client.id}`, "PATCH", { action: "entry", slotDate: entryForm.slotDate, values, notes: entryForm.notes });
      onEntries([saved, ...entries.filter(entry => entry.slotDate !== saved.slotDate)].sort((a, b) => b.slotDate.localeCompare(a.slotDate)));
      setEntryForm(null); setNotice(`${slotLabel(saved.slotDate)} salva.`);
    } catch (failure) { setEntryError((failure as Error).message); }
    finally { setSavingEntry(false); }
  }

  async function deleteEntry(slotDate: string) {
    if (!window.confirm(`Apagar as métricas de ${slotLabel(slotDate)}?`)) return;
    try { await apiJson(`/api/clients/care/${client.id}`, "PATCH", { action: "delete-entry", slotDate }); onEntries(entries.filter(entry => entry.slotDate !== slotDate)); setEntryForm(null); }
    catch (failure) { setEntryError((failure as Error).message); }
  }

  function openWeeklyMessage() {
    const base = entries.find(entry => weekday(entry.slotDate) === 5) || entries[0];
    if (!base) return;
    const lastWeek = byDate.get(addDaysToKey(base.slotDate, -7)) || entries.find(entry => entry.slotDate < base.slotDate);
    setMessage(weeklyMessage({ clientName: client.name, campaigns: profile.campaigns, entry: base.values, previous: lastWeek?.values, periodLabel: `semana até ${shortDate(base.slotDate)}` }));
  }

  const slotOptions = useMemo(() => {
    const list: string[] = []; let slot = currentSlot(today);
    for (let i = 0; i < 10; i++) { list.push(slot); slot = weekday(slot) === 5 ? addDaysToKey(slot, -3) : addDaysToKey(slot, -4); }
    return list;
  }, [today]);

  const status = <Panel title="Status e ajustes" subtitle={profile.statusSince ? `Status desde ${profile.statusSince.split("-").reverse().join("/")}` : undefined}>
    <StatusForm key={`${profile.version}`} profile={profile} users={users} editable={editable} onSave={next => saveProfile(next, "Status salvo.")} />
    {profile.status === "ativo" && <div className="mt-5 border-t border-gray-100 pt-4"><Disclosure summary="Conta de anúncios e conferência">
      <OperationFieldsPanel group="traffic" clientId={client.id} clientName={client.name} operation={detail.operations} editable={editable} onSaved={onOperation} />
    </Disclosure></div>}
  </Panel>;

  // ── Inactive or not informed: nothing else about traffic is shown ─────────
  if (profile.status !== "ativo") {
    const reason = INACTIVE_REASONS.find(item => item.value === profile.inactiveReason)?.label;
    return <div className="mx-auto max-w-2xl space-y-4">
      {notice && <p role="status" className="text-[13px] text-emerald-700">{notice}</p>}
      {profile.status === "inativo" && <div className="flex flex-col items-center rounded-[18px] border border-gray-200/70 bg-white px-6 py-10 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-gray-500"><MoonStar size={22} /></span>
        <h3 className={`mt-4 text-xl font-semibold text-gray-900 ${heading}`}>Tráfego inativo</h3>
        <p className="mt-1 text-sm text-gray-500">{reason}{profile.inactiveNote ? ` · ${profile.inactiveNote}` : ""}</p>
      </div>}
      {RENEWAL_REASONS.has(profile.inactiveReason) && profile.status === "inativo" && <div className="space-y-3">
        <Notice tone="warn" icon={CreditCard} title="Lembrar o cliente de renovar o pagamento" detail="A mensagem está pronta para enviar." />
        <div className="px-1"><Disclosure summary="Ver mensagem"><CopyBox text={renewal} onChange={setRenewal} phone={client.phone} /></Disclosure></div>
      </div>}
      {status}
    </div>;
  }

  // ── Active ────────────────────────────────────────────────────────────────
  const isFriday = weekday(today) === 5;
  const level = overall?.level ? LEVELS[overall.level] : null;
  const spend = latest ? profile.campaigns.reduce((sum, campaign) => sum + (latest.values[campaign.id] ? effectiveValues(campaign.metrics, latest.values[campaign.id], campaign.objective).spend || 0 : 0), 0) : 0;

  return <div className="space-y-5">
    {(detail.pending.length > 0 || (isFriday && latest?.slotDate === today) || notice) && <div className="space-y-2">
      {detail.pending.length > 0 && fillable.length > 0 && <Notice tone="warn" icon={CalendarClock} title={detail.pending.length === 1 ? `${slotLabel(detail.pending[0])} pendente` : `${detail.pending.length} medições pendentes`}
        detail={detail.pending.length > 1 ? detail.pending.map(slotLabel).join(" · ") : "Preenchimento de terça e sexta."}
        action={editable && <button type="button" className={softButton} onClick={() => openEntry(detail.pending[0])}>Preencher</button>} />}
      {isFriday && latest?.slotDate === today && <Notice tone="info" icon={Send} title="Hoje é sexta" detail="Envie o resumo da semana ao cliente." action={<button type="button" className={softButton} onClick={openWeeklyMessage}>Gerar mensagem</button>} />}
      {notice && <p role="status" className="px-1 text-[13px] text-emerald-700">{notice}</p>}
    </div>}

    {/* Overview */}
    <section className="rounded-[18px] border border-gray-200/70 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-6">
        <ScoreRing score={overall?.score ?? null} size={92} stroke={7} caption="de 100" />
        <div className="min-w-[12rem] flex-1">
          <p className={label}>Qualidade do tráfego</p>
          <p className={`mt-1 text-[26px] font-semibold leading-tight text-gray-900 ${heading}`}>{level?.label || (fillable.length ? "Sem medição" : "Crie uma campanha")}</p>
          <p className="mt-1 text-[13px] text-gray-500">{latest ? `${slotLabel(latest.slotDate)} · ${active.length} campanha${active.length === 1 ? "" : "s"} ativa${active.length === 1 ? "" : "s"}` : "Preencha as métricas na terça e na sexta."}</p>
        </div>
        <div className="flex flex-col items-start gap-1 sm:items-end">
          <Sparkline values={history} width={150} height={44} tone={scoreTone(overall?.score)} />
          {spend > 0 && <p className="text-xs text-gray-500">Investido na última medição <span className="font-semibold tabular-nums text-gray-900">{formatMetric(spend, "currency")}</span></p>}
        </div>
      </div>
      <div className="mt-6 flex flex-wrap gap-2 border-t border-gray-100 pt-5">
        {editable && fillable.length > 0 && <button type="button" className={solidButton} onClick={() => openEntry()}><Plus size={15} />Preencher métricas</button>}
        {entries.length > 0 && <button type="button" className={softButton} onClick={openWeeklyMessage}><Send size={15} />Mensagem de sexta</button>}
        {editable && <button type="button" className={softButton} onClick={() => setManaging(true)}><Layers size={15} />{profile.campaigns.length ? "Campanhas" : "Criar campanha"}</button>}
      </div>
    </section>

    {/* Campaigns */}
    {active.length > 0 ? <div className="grid gap-4 lg:grid-cols-2">
      {active.map(campaign => <CampaignCard key={campaign.id} campaign={campaign} entries={entries}
        onEdit={editable ? () => setManaging(campaign.id) : undefined} />)}
    </div> : <div className="rounded-[18px] border border-dashed border-gray-300 px-6 py-10 text-center">
      <p className={`text-base font-semibold text-gray-900 ${heading}`}>Nenhuma campanha ativa</p>
      <p className="mt-1 text-[13px] text-gray-500">Crie uma campanha para cada objetivo: Grupo VIP, reconhecimento, vendas…</p>
      {editable && <button type="button" className={`${solidButton} mt-4`} onClick={() => setManaging(true)}><Plus size={15} />Criar campanha</button>}
    </div>}

    {status}

    <Modal open={!!managing} onClose={() => setManaging(false)} title="Campanhas" size="xl">
      {managing && <CampaignManager key={String(managing)} initial={profile.campaigns} withSales={profile.hasConversionReport} startWith={typeof managing === "string" ? managing : null}
        onCancel={() => setManaging(false)}
        onSave={async campaigns => { await saveProfile({ ...profile, campaigns }, "Campanhas salvas."); setManaging(false); }} />}
    </Modal>

    <Modal open={!!entryForm} onClose={() => { if (!savingEntry) setEntryForm(null); }} title="Preencher métricas" size="xl">
      {entryForm && <div className="space-y-6">
        <Field label="Data"><select className={fieldClass} value={entryForm.slotDate} onChange={e => setEntryForm({ slotDate: e.target.value, notes: byDate.get(e.target.value)?.notes || "", values: formValues(e.target.value) })}>
          {slotOptions.map(slot => <option key={slot} value={slot}>{slotLabel(slot)}{byDate.has(slot) ? " · preenchida" : detail.pending.includes(slot) ? " · pendente" : ""}</option>)}
        </select></Field>
        <p className="-mt-3 text-xs text-gray-500">Números do período desde a última medição. O que ficar em branco é ignorado; as métricas automáticas se calculam sozinhas.</p>
        {fillable.map(campaign => <section key={campaign.id}>
          <div className="mb-3 flex items-center gap-2"><h4 className={`text-[15px] font-semibold text-gray-900 ${heading}`}>{campaign.name}</h4><Dot tone="info">{objectiveLabel(campaign.objective)}</Dot></div>
          <EntryInputs metrics={campaign.metrics} objective={campaign.objective} values={entryForm.values[campaign.id] || {}} onChange={values => setEntryForm({ ...entryForm, values: { ...entryForm.values, [campaign.id]: values } })} />
        </section>)}
        <Field label="Observação (opcional)"><textarea className={`${fieldClass} min-h-16`} maxLength={2000} value={entryForm.notes} onChange={e => setEntryForm({ ...entryForm, notes: e.target.value })} placeholder="Ex.: troquei o criativo, cliente demorou a responder…" /></Field>
        <ErrorNotice error={entryError} />
        <div className="flex flex-wrap justify-between gap-2 border-t border-gray-100 pt-4">
          <div>{byDate.has(entryForm.slotDate) && <button type="button" className={`${quietButton} text-red-700`} disabled={savingEntry} onClick={() => void deleteEntry(entryForm.slotDate)}><Trash2 size={15} />Apagar</button>}</div>
          <div className="flex gap-2"><button type="button" className={quietButton} disabled={savingEntry} onClick={() => setEntryForm(null)}>Cancelar</button>
            <button type="button" className={solidButton} disabled={savingEntry} onClick={() => void saveEntry()}>{savingEntry ? "Salvando…" : "Salvar"}</button></div>
        </div>
      </div>}
    </Modal>

    <Modal open={message !== null} onClose={() => setMessage(null)} title="Mensagem de sexta" size="lg">
      {message !== null && <div className="space-y-3">
        <p className="text-[13px] text-gray-500">Última sexta preenchida, comparada com a semana anterior. Revise e copie.</p>
        <CopyBox text={message} onChange={setMessage} phone={client.phone} />
      </div>}
    </Modal>
  </div>;
}

function EntryInputs({ metrics, objective, values, onChange }: { metrics: MetricDefinition[]; objective: string; values: Record<string, string>; onChange: (values: Record<string, string>) => void }) {
  const typed: Record<string, number> = {};
  for (const metric of metrics) { const parsed = parseLocaleNumber(values[metric.id] || ""); if (parsed !== null && !Number.isNaN(parsed)) typed[metric.id] = parsed; }
  const computed = effectiveValues(metrics, typed, objective);
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{metrics.map(metric => {
    const catalog = CATALOG_BY_KIND.get(metric.kind);
    const auto = catalog?.derived && !values[metric.id] && computed[metric.kind] !== undefined ? formatMetric(computed[metric.kind], metric.unit) : "";
    const suffix = metric.unit === "currency" ? "R$" : metric.unit === "percent" ? "%" : "";
    return <label key={metric.id} className="block space-y-1.5">
      <span className="flex items-center justify-between gap-2 text-xs font-medium text-gray-600">{metric.label}{catalog?.derived && <span className="font-normal text-gray-400">automática</span>}</span>
      <span className="relative block">
        {suffix && <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs text-gray-400">{suffix}</span>}
        <input inputMode="decimal" className={`${fieldClass} tabular-nums ${suffix ? "pl-9" : ""} ${auto ? "placeholder:text-gray-500" : ""}`} value={values[metric.id] || ""} placeholder={auto ? `= ${auto}` : ""} onChange={e => onChange({ ...values, [metric.id]: e.target.value })} />
      </span>
    </label>;
  })}</div>;
}
