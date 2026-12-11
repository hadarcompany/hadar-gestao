"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { formatDayMonthBR, getTodayKey } from "@/lib/dates";
import type { DashboardData } from "@/lib/dashboard-types";
import { statusLabel } from "@/lib/status-labels";
import { TASK_CATEGORIES, taskTypeLabel } from "@/lib/task-category";

const phrases = [
  "A meta do cliente é a sua estrela-guia. Navegue até ela.",
  "Toda boa entrega começa com uma pergunta bem feita.",
  "Uma prioridade clara vale mais que dez urgências.",
  "Antes de criar, entenda o que o cliente espera alcançar.",
  "O que parece complicado fica mais leve quando a equipe sabe o próximo passo.",
  "O melhor planejamento abre espaço para fazer bem feito.",
  "Detalhes bem resolvidos deixam mais tempo para boas ideias.",
  "Cuide das pequenas entregas. São elas que constroem confiança.",
  "Um bom prazo começa com uma conversa honesta.",
  "Olhe para o que funcionou hoje e use isso no trabalho de amanhã.",
  "Crie com intenção. Cada peça precisa cumprir um papel.",
  "Dar contexto é uma maneira de ajudar a equipe a decidir.",
  "Qualidade aparece quando todo mundo sabe o que precisa revisar.",
  "Entregar bem inclui avisar cedo quando o plano muda.",
];
const firstPhraseDay = Date.parse("2026-12-11T00:00:00Z");

export function DailyPhrase({ name }: { name?: string }) {
  const today = getTodayKey("America/Sao_Paulo");
  const dayIndex = Math.floor((Date.parse(today + "T00:00:00Z") - firstPhraseDay) / 86400000);
  const [offset, setOffset] = useState(0);
  const index = ((dayIndex + offset) % phrases.length + phrases.length) % phrases.length;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const greeting = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  const label = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(today + "T00:00:00Z"));
  return <div className="navy-daily-phrase">
    <p>Frase do dia · {label}</p>
    <h2>{greeting}{name ? `, ${name.split(" ")[0]}` : ""}</h2>
    <blockquote aria-live="polite">“{phrases[index]}”</blockquote>
    <div className="navy-phrase-controls">
      <button aria-label="Frase anterior" onClick={() => setOffset(value => value - 1)}><ChevronLeft size={18} /></button>
      <button aria-label="Próxima frase" onClick={() => setOffset(value => value + 1)}><ChevronRight size={18} /></button>
    </div>
  </div>;
}

export function DashboardSection({ title, description, children, expanded = false }: { title: string; description: string; children: ReactNode; expanded?: boolean }) {
  return <details className="navy-expandable" open={expanded}>
    <summary><span><strong>{title}</strong><small>{description}</small></span><ChevronDown size={18} aria-hidden="true" /></summary>
    <div className="navy-expandable-body">{children}</div>
  </details>;
}

export function DashboardOverview({ data, loading, name }: { data: DashboardData | null; loading: boolean; name?: string }) {
  const overview = data?.overview;
  const percent = overview?.week.total ? Math.round(overview.week.completed / overview.week.total * 100) : 0;
  const max = Math.max(1, ...(overview?.trend.map(row => row.completed) ?? []));
  const display = (value?: number | null) => value == null ? "—" : value;
  return <div className="navy-overview" aria-busy={loading}>
    <div className="navy-overview-pair">
      <DailyPhrase name={name} />
      <section className="navy-overview-panel" aria-labelledby="navy-week-progress">
        <h2 id="navy-week-progress">Sua semana</h2>
        <div className="navy-week-value">
          <div className="navy-week-ring" aria-hidden="true" style={{ "--week-progress": `${percent}%` } as CSSProperties}><span>{overview?.week.total ? `${percent}%` : "—"}</span></div>
          <div><strong>{overview ? `${overview.week.completed} de ${overview.week.total}` : "—"}</strong><p>Tarefas com prazo nesta semana concluídas</p></div>
        </div>
        {!!overview?.week.types?.length && <ul className="navy-week-types">{overview.week.types.map(group => {
          const value = group.type === "reel" ? "reels" : group.type;
          const label = TASK_CATEGORIES.find(category => category.value === value)?.label || taskTypeLabel({ type: value }) || "Sem categoria";
          return <li key={group.type}><span>{label}</span><span>{group.completed} de {group.total}</span>
            <progress aria-label={`Progresso de ${label}`} value={group.completed} max={group.total} /></li>;
        })}</ul>}
        <p className="navy-week-note">{overview ? `${overview.week.total - overview.week.completed} ainda por concluir` : loading ? "Carregando progresso…" : "Progresso indisponível."}</p>
      </section>
    </div>
    <dl className="navy-overview-metrics">
      <div><dt>Tarefas abertas</dt><dd>{display(overview?.open)}</dd></div>
      <div><dt>Atrasadas</dt><dd className={data?.stats.overdue ? "navy-danger-text" : ""}>{display(data?.stats.overdue)}</dd></div>
      <div><dt>Aguardando aprovação</dt><dd>{display(overview?.inReview)}</dd></div>
      {overview?.scheduled !== null && <div><dt>Publicações agendadas</dt><dd>{display(overview?.scheduled)}</dd></div>}
    </dl>
    <div className="navy-overview-pair">
      <section className="navy-overview-panel" aria-labelledby="navy-trend-title">
        <h2 id="navy-trend-title">Entregas concluídas</h2><p>Últimas oito semanas, incluindo a atual</p>
        {overview ? <ul className="navy-trend-chart">
          {overview.trend.map((row, index) => <li key={row.start} aria-label={`Semana de ${formatDayMonthBR(row.start)}: ${row.completed} concluídas`}>
            <div className="navy-trend-column" data-current={index === overview.trend.length - 1}><span>{row.completed}</span><i style={{ height: `${Math.max(2, row.completed / max * 78)}%` }} /></div>
            <time dateTime={row.start}>{formatDayMonthBR(row.start)}</time>
          </li>)}
        </ul> : <p className="navy-week-note">{loading ? "Carregando entregas…" : "Histórico indisponível."}</p>}
      </section>
      <section className="navy-overview-panel" aria-labelledby="navy-agenda-title">
        <h2 id="navy-agenda-title">Agenda de hoje</h2>
        {overview?.agenda.length ? <ul className="navy-agenda-list">{overview.agenda.map(task => <li key={task.id}>
          <strong>{task.title}</strong><span>{task.client ? `${task.client.name} · ` : ""}{statusLabel(task.status)}</span>
        </li>)}</ul> : <p className="navy-week-note">{overview ? "Nenhuma entrega em aberto para hoje." : loading ? "Carregando agenda…" : "Agenda indisponível."}</p>}
      </section>
    </div>
  </div>;
}
