"use client";

import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiJson, fieldClass, ErrorNotice } from "@/components/workflows/controls";
import { OperationFieldsPanel } from "./operation-fields";
import { Disclosure, Dot, Panel, ScoreRing, heading, healthLabel, healthTone, label, quietButton, solidButton, type CareDetail, type HealthScore } from "./shared";

const CHURN = [
  ["satisfactionDelivery", "Satisfação com as entregas"],
  ["serviceQuality", "Qualidade do atendimento"],
  ["deadlineCompliance", "Cumprimento de prazos"],
  ["perceivedResult", "Resultado percebido"],
  ["npsScore", "Indicaria a agência"],
] as const;
const QUALITY = [
  ["respondsTimely", "Responde em tempo hábil"],
  ["changeVolume", "Poucas alterações"],
  ["complaints", "Sem reclamações"],
  ["outOfScope", "Pede dentro do escopo"],
  ["financiallyWorth", "Vale a pena financeiramente"],
] as const;
type ScoreKey = (typeof CHURN)[number][0] | (typeof QUALITY)[number][0];
const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const SERIES = [
  { key: "Satisfação", color: "rgb(var(--brand-accent))" },
  { key: "Qualidade", color: "#10b981" },
] as const;

function ScoreRow({ label: name, value, onChange, disabled }: { label: string; value: number; onChange: (value: number) => void; disabled: boolean }) {
  return <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
    <span className="text-sm text-gray-800">{name}</span>
    <div role="radiogroup" aria-label={name} className="inline-flex rounded-xl bg-gray-100 p-0.5">
      {[0, 1, 2, 3, 4, 5].map(score => <button key={score} type="button" role="radio" aria-checked={Math.round(value) === score} disabled={disabled} onClick={() => onChange(score)}
        className={`h-7 w-8 rounded-[9px] text-[13px] font-medium tabular-nums transition-all duration-150 active:scale-95 ${Math.round(value) === score ? "bg-white text-gray-900 shadow-[0_1px_3px_rgb(14_8_32/0.14)]" : "text-gray-500 hover:text-gray-900"}`}>{score}</button>)}
    </div>
  </div>;
}

export function RelationshipSection({ detail, editable, onScores, onOperation }: {
  detail: CareDetail; editable: boolean; onScores: (scores: HealthScore[]) => void; onOperation: (operation: NonNullable<CareDetail["operations"]>) => void;
}) {
  const [year, month] = detail.today.split("-").map(Number);
  const [period, setPeriod] = useState({ month, year });
  const find = (p: { month: number; year: number }) => detail.scores.find(score => score.month === p.month && score.year === p.year);
  const existing = find(period);
  const toForm = (score?: HealthScore) => Object.fromEntries([...CHURN, ...QUALITY].map(([key]) => [key, score?.[key] ?? 0])) as Record<ScoreKey, number>;
  const [form, setForm] = useState(() => toForm(existing));
  const [observations, setObservations] = useState(existing?.observations || "");
  const [saving, setSaving] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const churnAvg = CHURN.reduce((sum, [key]) => sum + form[key], 0) / 5;
  const qualityAvg = QUALITY.reduce((sum, [key]) => sum + form[key], 0) / 5;
  const dirty = !existing || [...CHURN, ...QUALITY].some(([key]) => existing[key] !== form[key]) || (existing.observations || "") !== observations;

  function changePeriod(next: { month: number; year: number }) {
    setPeriod(next); const score = find(next);
    setForm(toForm(score)); setObservations(score?.observations || ""); setNotice(""); setError("");
  }

  async function save() {
    setSaving(true); setError(""); setNotice("");
    try {
      const saved: HealthScore = await apiJson(`/api/clients/care/${detail.client.id}`, "PATCH", { action: "nps", ...period, scores: form, observations });
      onScores([saved, ...detail.scores.filter(score => !(score.month === saved.month && score.year === saved.year))].sort((a, b) => b.year - a.year || b.month - a.month));
      setNotice(`${MONTHS[period.month - 1]}/${period.year} salvo`);
    } catch (failure) { setError((failure as Error).message); }
    finally { setSaving(false); }
  }

  const chart = useMemo(() => [...detail.scores].sort((a, b) => a.year - b.year || a.month - b.month).slice(-12)
    .map(score => ({ label: `${MONTHS[score.month - 1]}`, Satisfação: score.churnAvg, Qualidade: score.qualityAvg })), [detail.scores]);
  const periods = Array.from({ length: 12 }, (_, index) => { const date = new Date(Date.UTC(year, month - 1 - index, 1)); return { month: date.getUTCMonth() + 1, year: date.getUTCFullYear() }; });
  const latest = detail.scores[0];

  return <div className="space-y-5">
    {/* Summary */}
    <section className="grid gap-px overflow-hidden rounded-[18px] border border-gray-200/70 bg-gray-200/70 sm:grid-cols-3">
      {[
        { title: "Indicaria a agência", value: latest?.npsScore ?? null },
        { title: "Satisfação", value: latest?.churnAvg ?? null },
        { title: "Qualidade do cliente", value: latest?.qualityAvg ?? null },
      ].map(item => <div key={item.title} className="flex items-center gap-4 bg-white p-5">
        <ScoreRing score={item.value === null ? null : Math.round(item.value * 20)} size={56} stroke={5} />
        <div><p className={label}>{item.title}</p>
          <p className={`mt-0.5 text-[22px] font-semibold tabular-nums text-gray-900 ${heading}`}>{item.value === null ? "–" : item.value.toFixed(1)}<span className="text-sm font-normal text-gray-400"> /5</span></p>
          {item.value !== null && <Dot tone={healthTone(item.value)}>{healthLabel(item.value)}</Dot>}
        </div>
      </div>)}
    </section>
    {latest && <p className="-mt-2 px-1 text-xs text-gray-400">Última avaliação: {MONTHS[latest.month - 1]}/{latest.year}</p>}

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <Panel title="Avaliação do mês" subtitle="De 0 a 5. Uma vez por mês."
        actions={<select aria-label="Mês da avaliação" className={`${fieldClass} w-auto`} value={`${period.year}-${period.month}`} onChange={e => { const [y, m] = e.target.value.split("-").map(Number); changePeriod({ month: m, year: y }); }}>
          {periods.map(item => <option key={`${item.year}-${item.month}`} value={`${item.year}-${item.month}`}>{MONTHS[item.month - 1]}/{item.year}{find(item) ? " ✓" : ""}</option>)}
        </select>}>
        <div className="grid gap-x-10 lg:grid-cols-2">
          <div><div className="mb-1 flex items-center justify-between"><h4 className={`text-sm font-semibold text-gray-900 ${heading}`}>Satisfação</h4><Dot tone={healthTone(churnAvg)}>{churnAvg.toFixed(1)}</Dot></div>
            <div className="divide-y divide-gray-100">{CHURN.map(([key, name]) => <ScoreRow key={key} label={name} value={form[key]} disabled={!editable || saving} onChange={value => setForm({ ...form, [key]: value })} />)}</div></div>
          <div className="mt-6 lg:mt-0"><div className="mb-1 flex items-center justify-between"><h4 className={`text-sm font-semibold text-gray-900 ${heading}`}>Qualidade do cliente</h4><Dot tone={healthTone(qualityAvg)}>{qualityAvg.toFixed(1)}</Dot></div>
            <div className="divide-y divide-gray-100">{QUALITY.map(([key, name]) => <ScoreRow key={key} label={name} value={form[key]} disabled={!editable || saving} onChange={value => setForm({ ...form, [key]: value })} />)}</div></div>
        </div>
        <div className="mt-5"><Disclosure summary={observations ? "Observações do mês" : "Adicionar observação"} defaultOpen={!!observations}>
          <textarea aria-label="Observações do mês" className={`${fieldClass} min-h-20`} maxLength={4000} disabled={!editable || saving} value={observations} onChange={e => setObservations(e.target.value)} />
        </Disclosure></div>
        <ErrorNotice error={error} />
        {editable && <div className="mt-4 flex items-center justify-end gap-3">
          {notice && <span role="status" className="text-[13px] text-emerald-700">{notice}</span>}
          {existing && dirty && <button type="button" className={quietButton} disabled={saving} onClick={() => changePeriod(period)}>Descartar</button>}
          <button type="button" className={solidButton} disabled={saving || !dirty} onClick={() => void save()}>{saving ? "Salvando…" : existing ? "Atualizar" : "Salvar avaliação"}</button>
        </div>}
      </Panel>
      <Panel title="Relacionamento">
        <OperationFieldsPanel group="relationship" clientId={detail.client.id} clientName={detail.client.name} operation={detail.operations} editable={editable} onSaved={onOperation} />
      </Panel>
    </div>

    <Panel title="Evolução" subtitle="Médias mensais dos últimos meses avaliados."
      actions={<div className="flex gap-4">{SERIES.map(series => <span key={series.key} className="inline-flex items-center gap-1.5 text-xs text-gray-500"><span className="h-2 w-2 rounded-full" style={{ background: series.color }} />{series.key}</span>)}</div>}>
      {chart.length < 2 ? <p className="py-10 text-center text-[13px] text-gray-500">{chart.length ? "Avalie mais um mês para ver a evolução." : "Nenhuma avaliação ainda."}</p>
        : <div className="h-56"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chart} margin={{ top: 8, right: 8, bottom: 0, left: -28 }}>
          <defs>{SERIES.map((series, index) => <linearGradient key={series.key} id={`care-grad-${index}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={series.color} stopOpacity={0.22} /><stop offset="100%" stopColor={series.color} stopOpacity={0} /></linearGradient>)}</defs>
          <CartesianGrid vertical={false} stroke="rgb(var(--gray-200))" strokeDasharray="0" />
          <XAxis dataKey="label" axisLine={false} tickLine={false} fontSize={12} tick={{ fill: "rgb(var(--gray-500))" }} />
          <YAxis domain={[0, 5]} ticks={[0, 2.5, 5]} axisLine={false} tickLine={false} fontSize={12} tick={{ fill: "rgb(var(--gray-500))" }} />
          <Tooltip cursor={{ stroke: "rgb(var(--gray-300))" }} contentStyle={{ borderRadius: 12, border: "1px solid rgb(var(--gray-200))", fontSize: 12, background: "rgb(var(--gray-50))" }} />
          {SERIES.map((series, index) => <Area key={series.key} type="monotone" dataKey={series.key} stroke={series.color} strokeWidth={2} fill={`url(#care-grad-${index})`} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />)}
        </AreaChart></ResponsiveContainer></div>}
    </Panel>
  </div>;
}
