"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { PageHeader } from "@/components/page-header";
import { ErrorNotice, Field, buttonClass, fieldClass, primaryClass } from "@/components/workflows/controls";
import { addDaysToKey, formatDateKeyBR, formatDayMonthBR } from "@/lib/dates";
import { MAX_OVERDUE_REASON_LENGTH, type WeeklyOverdueTask } from "@/lib/weekly-overdue";

type Review = { howWasWeek: string; difficulties: string; improvements: string };
type Task = { id: string; title: string };
type Transfer = Task & { recipients: string[] };
type Week = {
  week: string; currentWeek: string; pendingWeek: string | null; canSubmit: boolean; mine: Review | null; completed: Task[]; transfers: Transfer[];
  overdueTasks: WeeklyOverdueTask[] | null;
};
const fields = [
  { name: "howWasWeek", label: "Como foi sua semana?" },
  { name: "difficulties", label: "Quais foram as maiores dificuldades?" },
  { name: "improvements", label: "O que podemos melhorar na próxima semana?" },
] as const;

export function WeeklyTaskList({ completed, transfers }: { completed: Task[]; transfers: Transfer[] }) {
  return <div className="grid gap-4 sm:grid-cols-2">
    <div>
      <h3 className="text-sm font-semibold text-gray-900">Concluídas ({completed.length})</h3>
      {completed.length ? <ul className="mt-2 max-h-52 space-y-1 overflow-y-auto pr-2 text-sm text-gray-700">{completed.map(task => <li className="break-words" key={task.id}>{task.title}</li>)}</ul>
        : <p className="mt-2 text-sm text-gray-600">Nenhuma tarefa concluída.</p>}
    </div>
    <div>
      <h3 className="text-sm font-semibold text-gray-900">Transferências realizadas ({transfers.length})</h3>
      {transfers.length ? <ul className="mt-2 max-h-52 space-y-1 overflow-y-auto pr-2 text-sm text-gray-700">{transfers.map(task =>
        <li className="break-words" key={task.id}>{task.title}{task.recipients.length > 0 && <span className="block text-xs text-gray-600">Para {task.recipients.join(", ")}</span>}</li>)}</ul>
        : <p className="mt-2 text-sm text-gray-600">Nenhuma transferência registrada.</p>}
    </div>
  </div>;
}

export function WeeklyOverdueTaskInfo({ task }: { task: WeeklyOverdueTask }) {
  return <>
    <p className="break-words text-sm font-semibold text-gray-900">{task.title}</p>
    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-600">
      {task.clientName && <span className="break-words">{task.clientName}</span>}
      <span>Prazo <time dateTime={task.dueOn}>{formatDateKeyBR(task.dueOn)}</time></span>
      {task.completedLate && <span>Concluída após as 17h de sexta</span>}
    </p>
  </>;
}

export function WeeklyCheckin() {
  const { user, refreshProfile } = useAuth();
  const [selection, setSelection] = useState("");
  const [week, setWeek] = useState<Week | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [missing, setMissing] = useState<string[]>([]);
  const formRef = useRef<HTMLFormElement>(null);
  const pending = user?.weeklyCheckin?.pendingWeek;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setMissing([]);
    const chosen = pending || selection;
    fetch(`/api/weekly-reviews?activity=1${chosen ? `&week=${chosen}` : ""}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw Error(data.error || "Não foi possível carregar a semana.");
        if (data.pendingWeek !== (pending ?? null)) refreshProfile();
        if (!controller.signal.aborted) setWeek(data);
      })
      .catch(error => { if (!controller.signal.aborted) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [pending, selection, refresh, refreshProfile]);

  useEffect(() => {
    if (!saving && missing.length) {
      const control = formRef.current?.elements.namedItem(`overdue:${missing[0]}`);
      if (control instanceof HTMLTextAreaElement) control.focus();
    }
  }, [missing, saving]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!week?.canSubmit) return;
    const form = new FormData(event.currentTarget);
    const reflection = Object.fromEntries(fields.map(({ name }) => [name, form.get(name)]));
    const overdueReasons = Object.fromEntries((week.overdueTasks || []).map(task => [task.id, form.get(`overdue:${task.id}`)]));
    setError("");
    setMissing([]);
    setNotice("");
    setSaving(true);
    try {
      const response = await fetch("/api/weekly-reviews", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...reflection, overdueReasons, week: week.week }) });
      if (!response.ok) {
        const data = await response.json();
        if (response.status === 422 && Array.isArray(data.overdueTasks) && Array.isArray(data.missingTaskIds)) {
          setWeek(current => current && { ...current, overdueTasks: data.overdueTasks });
          setMissing(data.missingTaskIds);
        }
        throw Error(data.error || "Não foi possível enviar.");
      }
      setNotice("Resposta enviada.");
      setSelection(week.week);
      setRefresh(value => value + 1);
      refreshProfile();
    } catch (error) { setError((error as Error).message); }
    finally { setSaving(false); }
  }

  return <div className="space-y-4">
    <PageHeader title="Minha semana" description="Confira suas entregas e registre o que precisa melhorar." />
    {week?.pendingWeek && <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Responda antes de continuar trabalhando.</p>}
    <ErrorNotice error={error} />
    {error && !week && <button className={buttonClass} onClick={() => setRefresh(value => value + 1)}>Tentar novamente</button>}
    {notice && <p role="status" className="text-sm text-gray-700">{notice}</p>}
    {loading && <p role="status" className="text-sm text-gray-600">Carregando sua semana…</p>}
    {week && <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={buttonClass} aria-label="Semana anterior" disabled={!!week.pendingWeek || loading || saving} onClick={() => { setNotice(""); setSelection(addDaysToKey(week.week, -7)); }}><ChevronLeft size={18} /></button>
        <span className="text-sm font-medium text-gray-900">{formatDayMonthBR(week.week)} a {formatDayMonthBR(addDaysToKey(week.week, 6))}</span>
        <button type="button" className={buttonClass} aria-label="Próxima semana" disabled={week.week >= week.currentWeek || !!week.pendingWeek || loading || saving} onClick={() => { setNotice(""); setSelection(addDaysToKey(week.week, 7)); }}><ChevronRight size={18} /></button>
      </div>
      <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 sm:p-5" aria-labelledby="my-week-activity">
        <h2 id="my-week-activity" className="font-semibold text-gray-900">Sua atividade na semana</h2>
        <WeeklyTaskList completed={week.completed} transfers={week.transfers} />
      </section>
      <form key={`${week.week}:${refresh}`} ref={formRef} onSubmit={submit} className="space-y-4">
        <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 sm:p-5" aria-labelledby="my-week-overdue">
          <h2 id="my-week-overdue" className="font-semibold text-gray-900">{week.mine && !week.canSubmit ? "Justificativas por tarefa" : "Tarefas a justificar"}{week.overdueTasks?.length ? ` (${week.overdueTasks.length})` : ""}</h2>
          {week.overdueTasks?.length ? <>
            {week.canSubmit && <p className="text-sm text-gray-600">Explique por que cada tarefa ficou aberta. As entregas previstas para sexta também entram na revisão.</p>}
            <ul className="divide-y divide-gray-200">
              {week.overdueTasks.map((task, index) => {
                const fieldId = `weekly-overdue-${index}`;
                const invalid = missing.includes(task.id);
                return <li key={task.id} className="space-y-2 py-3 first:pt-1 last:pb-0">
                  <WeeklyOverdueTaskInfo task={task} />
                  {week.canSubmit ? <div>
                    <label className="mb-1.5 block text-sm font-medium text-gray-700" htmlFor={fieldId}>Por que ficou pendente?<span className="sr-only"> {task.title}</span></label>
                    <textarea id={fieldId} name={`overdue:${task.id}`} className={fieldClass} rows={2}
                      maxLength={MAX_OVERDUE_REASON_LENGTH} defaultValue={task.reason || ""} required disabled={loading || saving}
                      aria-invalid={invalid || undefined} aria-describedby={invalid ? fieldId + "-error" : undefined} />
                    {invalid && <p id={fieldId + "-error"} className="mt-1 text-sm text-red-700">Informe a justificativa desta tarefa.</p>}
                  </div> : task.reason && <p className="whitespace-pre-wrap break-words text-sm text-gray-700">{task.reason}</p>}
                </li>;
              })}
            </ul>
          </> : <p className="text-sm text-gray-600">{week.overdueTasks === null ? "Esta revisão foi enviada antes do registro por tarefa." : "Nenhuma tarefa a justificar nesta semana."}</p>}
        </section>
        <section className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 sm:p-5" aria-labelledby="my-week-form">
          <h2 id="my-week-form" className="font-semibold text-gray-900">Reflexão semanal</h2>
          <p className="text-sm text-gray-600">Prazo de envio na sexta-feira, às 17h (Brasília).</p>
          {!week.canSubmit && week.week === week.currentWeek && <p className="text-sm text-gray-600">O envio abre na sexta-feira.</p>}
          {(week.canSubmit || week.mine) && <div className="space-y-4">
            {fields.map(field => <Field label={field.label} key={field.name}>
              <textarea className={fieldClass} rows={3} maxLength={5000} required name={field.name} readOnly={!week.canSubmit} disabled={loading || saving}
                defaultValue={week.mine?.[field.name] || ""} placeholder={field.name === "difficulties" ? "Se não houve dificuldades, registre isso aqui." : undefined} />
            </Field>)}
            {week.canSubmit && <button className={primaryClass} type="submit" disabled={loading || saving}>{saving ? "Enviando…" : "Enviar resposta"}</button>}
          </div>}
        </section>
      </form>
    </div>}
  </div>;
}
