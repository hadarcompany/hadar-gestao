"use client";

import { useMemo, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiJson, buttonClass, fieldClass, primaryClass, ErrorNotice, Field } from "@/components/workflows/controls";
import { OperationFieldsPanel } from "./operation-fields";
import { Card, Pill, healthLabel, healthTone, type CareDetail, type HealthScore } from "./shared";

const CHURN = [
  ["satisfactionDelivery", "Satisfação com entregas"],
  ["serviceQuality", "Qualidade do atendimento"],
  ["deadlineCompliance", "Cumprimento de prazos"],
  ["perceivedResult", "Resultado percebido"],
  ["npsScore", "Probabilidade de indicar (NPS)"],
] as const;
const QUALITY = [
  ["respondsTimely", "Responde em tempo hábil"],
  ["changeVolume", "Volume de alterações (5 = poucas)"],
  ["complaints", "Reclamações (5 = nenhuma)"],
  ["outOfScope", "Demandas fora do escopo (5 = nenhuma)"],
  ["financiallyWorth", "Vale a pena financeiramente"],
] as const;
type ScoreKey = (typeof CHURN)[number][0] | (typeof QUALITY)[number][0];
const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

function ScoreInput({ label, value, onChange, disabled }: { label: string; value: number; onChange: (value: number) => void; disabled: boolean }) {
  return <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 py-2 last:border-0">
    <span className="text-sm text-gray-700">{label}</span>
    <div role="radiogroup" aria-label={label} className="flex gap-1">
      {[0, 1, 2, 3, 4, 5].map(score => <button key={score} type="button" role="radio" aria-checked={value === score} disabled={disabled} onClick={() => onChange(score)}
        className={`h-8 w-8 rounded-lg border text-sm font-semibold tabular-nums transition-colors ${value === score ? "border-accent bg-accent text-white" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"}`}>{score}</button>)}
    </div>
  </div>;
}

export function RelationshipSection({ detail, editable, onScores, onOperation }: {
  detail: CareDetail; editable: boolean; onScores: (scores: HealthScore[]) => void; onOperation: (operation: NonNullable<CareDetail["operations"]>) => void;
}) {
  const [year, month] = detail.today.split("-").map(Number);
  const [period, setPeriod] = useState({ month, year });
  const existing = detail.scores.find(score => score.month === period.month && score.year === period.year);
  const blank = () => Object.fromEntries([...CHURN, ...QUALITY].map(([key]) => [key, existing?.[key] ?? 0])) as Record<ScoreKey, number>;
  const [form, setForm] = useState(blank);
  const [observations, setObservations] = useState(existing?.observations || "");
  const [saving, setSaving] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const churnAvg = CHURN.reduce((sum, [key]) => sum + form[key], 0) / 5;
  const qualityAvg = QUALITY.reduce((sum, [key]) => sum + form[key], 0) / 5;

  function changePeriod(next: { month: number; year: number }) {
    setPeriod(next);
    const score = detail.scores.find(item => item.month === next.month && item.year === next.year);
    setForm(Object.fromEntries([...CHURN, ...QUALITY].map(([key]) => [key, score?.[key] ?? 0])) as Record<ScoreKey, number>);
    setObservations(score?.observations || ""); setNotice(""); setError("");
  }

  async function save() {
    setSaving(true); setError(""); setNotice("");
    try {
      const saved: HealthScore = await apiJson(`/api/clients/care/${detail.client.id}`, "PATCH", { action: "nps", ...period, scores: form, observations });
      onScores([saved, ...detail.scores.filter(score => !(score.month === saved.month && score.year === saved.year))].sort((a, b) => b.year - a.year || b.month - a.month));
      setNotice(`Avaliação de ${MONTHS[period.month - 1]}/${period.year} salva.`);
    } catch (failure) { setError((failure as Error).message); }
    finally { setSaving(false); }
  }

  const chart = useMemo(() => [...detail.scores].sort((a, b) => a.year - b.year || a.month - b.month).slice(-12)
    .map(score => ({ label: `${MONTHS[score.month - 1]}/${String(score.year).slice(2)}`, Churn: score.churnAvg, Qualidade: score.qualityAvg, NPS: score.npsScore })), [detail.scores]);
  const periods = Array.from({ length: 12 }, (_, index) => { const date = new Date(Date.UTC(year, month - 1 - index, 1)); return { month: date.getUTCMonth() + 1, year: date.getUTCFullYear() }; });
  const dirty = !existing || [...CHURN, ...QUALITY].some(([key]) => existing[key] !== form[key]) || (existing.observations || "") !== observations;

  return <div className="space-y-5">
    <div className="grid gap-5 xl:grid-cols-[1fr_22rem]">
      <Card title="Avaliação mensal (NPS)" description="De 0 a 5. Preencha uma vez por mês para acompanhar risco de churn e qualidade do cliente."
        actions={<select aria-label="Mês da avaliação" className={`${fieldClass} w-auto`} value={`${period.year}-${period.month}`} onChange={e => { const [y, m] = e.target.value.split("-").map(Number); changePeriod({ month: m, year: y }); }}>
          {periods.map(item => { const has = detail.scores.some(score => score.month === item.month && score.year === item.year); return <option key={`${item.year}-${item.month}`} value={`${item.year}-${item.month}`}>{MONTHS[item.month - 1]}/{item.year}{has ? " · avaliado" : ""}</option>; })}
        </select>}>
        <div className="grid gap-6 lg:grid-cols-2">
          <div><div className="mb-2 flex items-center justify-between"><h4 className="text-sm font-semibold text-gray-900">Risco de churn</h4><Pill tone={healthTone(churnAvg)}>{churnAvg.toFixed(1)} · {healthLabel(churnAvg)}</Pill></div>
            {CHURN.map(([key, label]) => <ScoreInput key={key} label={label} value={form[key]} disabled={!editable || saving} onChange={value => setForm({ ...form, [key]: value })} />)}</div>
          <div><div className="mb-2 flex items-center justify-between"><h4 className="text-sm font-semibold text-gray-900">Qualidade do cliente</h4><Pill tone={healthTone(qualityAvg)}>{qualityAvg.toFixed(1)} · {healthLabel(qualityAvg)}</Pill></div>
            {QUALITY.map(([key, label]) => <ScoreInput key={key} label={label} value={form[key]} disabled={!editable || saving} onChange={value => setForm({ ...form, [key]: value })} />)}</div>
        </div>
        <div className="mt-4"><Field label="Observações do mês"><textarea className={`${fieldClass} min-h-20`} maxLength={4000} disabled={!editable || saving} value={observations} onChange={e => setObservations(e.target.value)} /></Field></div>
        <ErrorNotice error={error} />
        {notice && <p role="status" className="mt-2 text-sm text-emerald-800">{notice}</p>}
        {editable && <div className="mt-4 flex justify-end gap-2">
          {existing && dirty && <button type="button" className={buttonClass} disabled={saving} onClick={() => changePeriod(period)}>Descartar</button>}
          <button type="button" className={primaryClass} disabled={saving || !dirty} onClick={() => void save()}>{saving ? "Salvando…" : existing ? "Atualizar avaliação" : "Salvar avaliação"}</button>
        </div>}
      </Card>
      <Card title="Relacionamento" description="Temperatura do cliente e links de apoio.">
        <OperationFieldsPanel group="relationship" clientId={detail.client.id} clientName={detail.client.name} operation={detail.operations} editable={editable} onSaved={onOperation} />
      </Card>
    </div>
    <Card title="Evolução" description="Médias mensais dos últimos 12 meses avaliados.">
      {chart.length < 2 ? <p className="py-8 text-center text-sm text-gray-600">{chart.length ? "Avalie mais um mês para ver a evolução." : "Nenhuma avaliação registrada ainda."}</p>
        : <div className="h-64"><ResponsiveContainer width="100%" height="100%"><LineChart data={chart} margin={{ top: 8, right: 16, bottom: 0, left: -16 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" /><XAxis dataKey="label" fontSize={12} /><YAxis domain={[0, 5]} fontSize={12} /><Tooltip /><Legend />
          <Line type="monotone" dataKey="Churn" stroke="#ea580c" strokeWidth={2} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="Qualidade" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="NPS" stroke="#059669" strokeWidth={2} dot={{ r: 3 }} />
        </LineChart></ResponsiveContainer></div>}
    </Card>
  </div>;
}
