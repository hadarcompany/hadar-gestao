"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useInstance } from "@/contexts/brand-context";
import { useAuth } from "@/contexts/auth-context";
import { WeeklyOverdueTaskInfo, WeeklyTaskList } from "@/components/weekly/weekly-checkin";
import { apiJson, buttonClass, ErrorNotice } from "@/components/workflows/controls";
import { addDaysToKey, formatDayMonthBR } from "@/lib/dates";
import { canView } from "@/lib/permissions";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { WeeklyOverdueTask } from "@/lib/weekly-overdue";

type Report = {
  week: string; end: string; current: string;
  people: {
    id: string; name: string;
    review: { howWasWeek: string; difficulties: string; improvements: string } | null;
    completed: { id: string; title: string }[];
    transfers: { id: string; title: string; recipients: string[] }[];
    overdueTasks: WeeklyOverdueTask[] | null;
  }[];
};

export function WeeklyReport() {
  const { user } = useAuth();
  const hadar = useInstance() === "hadar";
  const admin = user?.role === "ADMIN";
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [week, setWeek] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!hadar || !admin) return;
    let active = true;
    setError("");
    setLoading(true);
    apiJson(`/api/weekly-reviews/report${week ? `?week=${week}` : ""}`)
      .then(result => { if (active) setReport(result); })
      .catch(error => { if (active) setError(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [hadar, admin, retry, week]);
  if (!hadar || !user || (!admin && !user.weeklyCheckin?.configured && !canView(user, "minha-semana"))) return null;

  return <section className="navy-panel mt-5" aria-labelledby="weekly-report-title">
    <div className="navy-panel-heading">
      <div><h2 id="weekly-report-title">{admin ? "Relatório da equipe" : "Minha semana"}</h2>
        <p>{report ? `${formatDayMonthBR(report.week)} a ${formatDayMonthBR(report.end)}` : "Revisão semanal"}</p></div>
      <div className="flex flex-wrap items-center gap-2">
        {report && <>
          <button type="button" className={buttonClass} aria-label="Relatório da semana anterior" disabled={loading} onClick={() => setWeek(addDaysToKey(report.week, -7))}><ChevronLeft size={15} /></button>
          <button type="button" className={buttonClass} aria-label="Relatório da próxima semana" disabled={loading || report.week >= report.current} onClick={() => setWeek(addDaysToKey(report.week, 7))}><ChevronRight size={15} /></button>
        </>}
        <Link href="/minha-semana" className="navy-text-link">Minha semana</Link>
      </div>
    </div>
    {admin && <div className="space-y-2 px-4 pb-4 sm:px-6">
      {error && <><ErrorNotice error={error} /><button className={buttonClass} onClick={() => setRetry(value => value + 1)}>Tentar novamente</button></>}
      {!error && !report && <p role="status" className="text-sm text-gray-600">Carregando relatório…</p>}
      {report && !report.people.length && <p className="text-sm text-gray-600">Nenhum membro nesta semana.</p>}
      {report?.people.map(person => <details key={person.id} className="rounded-lg border border-gray-200 p-3">
        <summary className="cursor-pointer text-sm font-medium text-gray-900">
          {person.name}
          <span className="ml-2 text-xs font-normal text-gray-600">{person.completed.length} concluídas · {person.transfers.length} transferências{person.overdueTasks?.length ? ` · ${person.overdueTasks.length} ${person.review ? "com justificativa" : "a justificar"}` : ""} · {person.review ? "Respondeu" : "Sem resposta"}</span>
        </summary>
        <div className="mt-3 space-y-4">
          <WeeklyTaskList completed={person.completed} transfers={person.transfers} />
          <div className="border-t border-gray-200 pt-3">
            <h3 className="text-sm font-semibold text-gray-900">Justificativas por tarefa</h3>
            {person.overdueTasks?.length ? <ul className="mt-2 divide-y divide-gray-200">
              {person.overdueTasks.map(task => <li key={task.id} className="py-2 first:pt-0">
                <WeeklyOverdueTaskInfo task={task} />
                <p className="mt-2 whitespace-pre-wrap break-words text-sm text-gray-700">{task.reason || "Aguardando justificativa."}</p>
              </li>)}
            </ul> : <p className="mt-2 text-sm text-gray-600">{person.overdueTasks === null ? "Esta revisão foi enviada antes do registro por tarefa." : "Nenhuma tarefa a justificar."}</p>}
          </div>
          {person.review && <dl className="space-y-3 text-sm text-gray-700">
            <div><dt className="font-semibold">Como foi a semana</dt><dd className="whitespace-pre-wrap break-words">{person.review.howWasWeek}</dd></div>
            <div><dt className="font-semibold">Dificuldades</dt><dd className="whitespace-pre-wrap break-words">{person.review.difficulties || "—"}</dd></div>
            <div><dt className="font-semibold">Melhorias para a próxima semana</dt><dd className="whitespace-pre-wrap break-words">{person.review.improvements || "—"}</dd></div>
          </dl>}
        </div>
      </details>)}
    </div>}
  </section>;
}
