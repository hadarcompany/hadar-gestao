"use client";

import { useEffect, useState } from "react";
import { Activity, ArrowRightLeft, FilePlus2, MessageSquare, Paperclip, RefreshCw } from "lucide-react";
import type { ChatPerson } from "@/lib/team-chat";
import type { TeamActivity } from "@/lib/team-activity";
import { apiJson, buttonClass, ErrorNotice } from "@/components/workflows/controls";

type Event = Omit<TeamActivity, "at"> & { at: string };
const actions = {
  created: { name: "registrou a criação de", icon: FilePlus2 },
  commented: { name: "comentou em", icon: MessageSquare },
  transferred: { name: "transferiu a responsabilidade de", icon: ArrowRightLeft },
  attached: { name: "anexou um arquivo em", icon: Paperclip },
};
const format = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export function TeamActivityPanel({ members }: { members: ChatPerson[] }) {
  const [person, setPerson] = useState("");
  const [record, setRecord] = useState<{ person: string; events: Event[] }>();
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    setBusy(true);
    setError("");
    apiJson(`/api/team-chat?activity=1${person ? `&actor=${encodeURIComponent(person)}` : ""}`)
      .then(result => { if (alive) setRecord({ person, events: result.events }); })
      .catch(error => { if (alive) setError(error.message); })
      .finally(() => { if (alive) setBusy(false); });
    return () => { alive = false; };
  }, [person, version]);
  const events = record?.person === person ? record.events : undefined;

  return <div className="p-4 sm:p-5" aria-busy={busy}>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h3 className="flex items-center gap-2 font-semibold text-gray-900"><Activity size={17} />Atividade recente</h3>
        <p className="mt-1 text-xs text-gray-600">Últimos 30 dias · até 40 registros de tarefas</p></div>
      <div className="flex items-center gap-2">
        <select aria-label="Filtrar atividade por pessoa" className="min-w-0 max-w-[190px] rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm" value={person} onChange={event => setPerson(event.target.value)}>
          <option value="">Todas as pessoas</option>
          {members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
        </select>
        <button aria-label="Atualizar atividade" className={buttonClass} disabled={busy} onClick={() => setVersion(value => value + 1)}><RefreshCw size={15} /></button>
      </div>
    </div>
    <ErrorNotice error={error} />
    {busy && !events && <p role="status" className="pt-4 text-sm text-gray-600">Carregando atividade…</p>}
    {!busy && !error && !events?.length && <p className="pt-4 text-sm text-gray-600">Nenhuma atividade de tarefa para este filtro.</p>}
    <ol className="mt-4 max-h-[57dvh] divide-y divide-gray-100 overflow-y-auto">
      {events?.map(event => {
        const action = actions[event.kind], Icon = action.icon;
        return <li key={`${event.kind}:${event.id}`} className="flex gap-3 py-3">
          <Icon size={16} className="mt-1 shrink-0 text-gray-500" aria-hidden="true" />
          <div className="min-w-0 break-words text-sm text-gray-700">
            <p><strong className="text-gray-900">{event.actor?.name || "Pessoa não identificada"}</strong> {action.name} <strong className="text-gray-900">{event.task.title}</strong></p>
            <time className="mt-1 block text-xs text-gray-600" dateTime={event.at}>{format.format(new Date(event.at))}</time>
          </div>
        </li>;
      })}
    </ol>
  </div>;
}
