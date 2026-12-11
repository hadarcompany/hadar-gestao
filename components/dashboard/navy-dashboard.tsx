"use client";

import Link from "next/link";
import { ArrowRight, ArrowUpRight, CalendarDays, Check, Plus, RefreshCw } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { canEdit } from "@/lib/permissions";
import { type DashboardData } from "@/lib/dashboard-types";
import { type TaskData } from "@/lib/types";
import { formatDateBR, formatDayMonthBR, getTaskBucket } from "@/lib/dates";
import { ClientIdentity } from "@/components/clients/client-identity";
import { Avatar } from "@/components/ui/avatar";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { StatusBadge } from "@/components/tasks/status-badge";
import { PriorityBadge } from "@/components/tasks/priority-badge";
import { BrandLoading } from "@/components/brand/loading-screen";
import { CommercialPanel } from "./commercial-panel";
import { DashboardOverview, DashboardSection } from "./overview";
import { useState } from "react";
import { WeeklyReport } from "./weekly-report";

const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

interface Props {
  data: DashboardData | null;
  loading: boolean;
  financialVisible: boolean;
  financialSummary: DashboardData["financialSummary"];
  financialLoading: boolean;
  financialError: string;
  onRetryFinance: () => void;
  range: { from: string; to: string };
  isCustom: boolean;
  onRangeChange: (from: string, to: string) => void;
  onResetRange: () => void;
  refreshError: string;
  financeSyncing: boolean;
  syncNotice: string;
  onSyncFinance: () => void;
  onOpenTask: (task: TaskData) => void;
  onTaskUpdated: (task: TaskData) => void;
  onNewTask: () => void;
}

export function NavyDashboard(props: Props) {
  const { data, loading, range, onOpenTask, onTaskUpdated } = props;
  const { user } = useAuth();
  const finance = props.financialVisible ? props.financialSummary : null;
  const stats = data?.stats;
  const [taskError, setTaskError] = useState("");
  async function changeTask(task: TaskData, changes: Record<string, string>) {
    setTaskError("");
    try {
      const response = await fetch(`/api/tasks/${task.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(changes) });
      if (!response.ok) throw Error();
      onTaskUpdated(await response.json());
    } catch { setTaskError("Não foi possível salvar a alteração. Tente novamente."); }
  }
  return <div className="navy-dashboard">
    <div className="navy-page-heading">
      <h1>Visão geral</h1>
      <div className="navy-section-actions">
        <Link href="/meu-trabalho" className="navy-button-secondary">Meu trabalho <ArrowUpRight size={16} /></Link>
        {!!user && canEdit(user, "tarefas") && <button type="button" className="navy-button-primary" onClick={props.onNewTask}><Plus size={16} />Nova tarefa</button>}
      </div>
    </div>
    {props.refreshError && <p role="alert" className="navy-notice navy-notice-danger">{props.refreshError}</p>}

    <DashboardOverview data={data} loading={loading} name={user?.name} />
    <DashboardSection title="Operação" description="Entregas, prazos e renovações" expanded>
    <section aria-labelledby="navy-operation-title" className="navy-operation">
      <div className="navy-section-heading"><div><h2 id="navy-operation-title">Entregas e prazos</h2></div><DateRangePicker from={range.from} to={range.to} isCustom={props.isCustom} onChange={props.onRangeChange} onResetToCurrentWeek={props.onResetRange} /></div>
      <dl className="navy-operation-stats">
        {[{ label: "A fazer", value: stats?.pending, tone: "neutral" }, { label: "Em andamento", value: stats?.inProgress, tone: "violet" }, { label: "Atrasadas", value: stats?.overdue, tone: "coral" }, { label: "Concluídas no período", value: stats?.completedInRange, tone: "mint" }].map(item => <div key={item.label} data-tone={item.tone}><dt><span className="navy-status-dot" />{item.label}</dt><dd>{loading && !stats ? "—" : item.value ?? 0}</dd></div>)}
      </dl>
      <div className="navy-work-grid">
        <div className="navy-panel navy-deliveries">
          <div className="navy-panel-heading"><div><h3>Entregas no período</h3><p>Selecione uma tarefa para ver todos os detalhes.</p></div><Link href="/tarefas" className="navy-text-link">Ver todas <ArrowRight size={15} /></Link></div>
          {loading && !data && <BrandLoading label="Carregando entregas…"><span /></BrandLoading>}
          {loading && data && <p role="status" className="navy-section-footnote px-6 pb-3">Atualizando entregas…</p>}
          {taskError && <p role="alert" className="navy-notice navy-notice-danger">{taskError}</p>}
          {!loading && !data?.nextDeliveries.length ? <div className="navy-empty"><Check size={24} /><p>Nenhuma entrega prevista neste período.</p><Link href="/tarefas">Ir para tarefas <ArrowRight size={14} /></Link></div> : <ul className="navy-delivery-list">
            {data?.nextDeliveries.map(task => {
              const editable = !!user && (canEdit(user, "tarefas") || canEdit(user, "meu-trabalho") && task.assignees.some(a => a.user.id === user.id));
              return <li key={task.id}>
                <div className="navy-delivery-title"><button onClick={() => onOpenTask(task)}>{task.title}</button><span>{task.client?.name || "Sem cliente"}</span></div>
                <div className="navy-delivery-state"><StatusBadge status={task.status} onChange={editable ? status => void changeTask(task, { status }) : undefined} /><PriorityBadge priority={task.priority} onChange={editable ? priority => void changeTask(task, { priority }) : undefined} /></div>
                <div className="navy-delivery-people" aria-label={task.assignees.map(a => a.user.name).join(", ") || "Sem responsável"}>{task.assignees.slice(0, 3).map(a => <Avatar key={a.user.id} name={a.user.name} image={a.user.image} size={28} />)}{task.assignees.length > 3 && <span>+{task.assignees.length - 3}</span>}</div>
                <button onClick={() => onOpenTask(task)} className="navy-delivery-date" data-overdue={getTaskBucket(task) === "OVERDUE"}><CalendarDays size={14} />{task.dueDate ? formatDayMonthBR(task.dueDate) : "Sem prazo"}</button>
              </li>;
            })}
          </ul>}
        </div>
        <aside className="navy-panel navy-renewals" aria-labelledby="navy-renewal-title">
          <div className="navy-panel-heading"><div><h3 id="navy-renewal-title">Renovações</h3><p>Nos próximos 30 dias</p></div><CalendarDays size={18} aria-hidden="true" /></div>
          {loading && !data ? <p role="status" className="navy-empty navy-empty-small">Carregando renovações…</p> : data?.upcomingRenewals.length ? <ul>{data.upcomingRenewals.map(client => <li key={client.id}><ClientIdentity client={client} wrap /><time dateTime={client.renewalDate}>{formatDayMonthBR(client.renewalDate)}</time></li>)}</ul> : <div className="navy-empty navy-empty-small"><p>{!data && props.refreshError ? "Não foi possível carregar as renovações." : "Nenhuma renovação próxima."}</p></div>}
          <Link href="/clientes" className="navy-text-link navy-panel-footer">Ver clientes <ArrowRight size={15} /></Link>
        </aside>
      </div>
    </section>
    </DashboardSection>
    <WeeklyReport />

    {props.financialVisible && <DashboardSection title="Financeiro" description="Recebimentos, despesas e próximos vencimentos">
    {props.financialVisible && !finance && <section className="navy-finance" aria-labelledby="navy-finance-loading-title"><div className="navy-section-heading"><div><h2 id="navy-finance-loading-title">Financeiro</h2><p>As cobranças são conferidas com o Asaas separadamente.</p></div><Link href="/financeiro" className="navy-text-link">Ver financeiro <ArrowUpRight size={16} /></Link></div><div className="navy-panel">{props.financialLoading ? <BrandLoading label="Conferindo o financeiro com o Asaas…"><span /></BrandLoading> : <div className="navy-empty"><p role="alert">{props.financialError || "Não foi possível carregar o resumo financeiro."}</p><button onClick={props.onRetryFinance} className="navy-button-secondary mt-4">Tentar novamente</button></div>}</div></section>}
    {finance && <section aria-labelledby="navy-finance-title" className="navy-finance">
      <div className="navy-section-heading"><div><h2 id="navy-finance-title">Financeiro</h2><p>Mês atual · Asaas e competência ajustada</p></div><div className="navy-section-actions">{(user?.role === "ADMIN" || user?.permissions?.financeiro === "edit") && <button className="navy-button-secondary" onClick={props.onSyncFinance} disabled={props.financeSyncing}><RefreshCw size={15} className={props.financeSyncing ? "animate-spin" : ""} />{props.financeSyncing ? "Sincronizando…" : "Sincronizar Asaas"}</button>}<Link href="/financeiro" className="navy-text-link">Ver financeiro <ArrowUpRight size={16} /></Link></div></div>
      {props.syncNotice && <p role="status" className="navy-notice">{props.syncNotice}</p>}
      {props.financialError && <p role="alert" className="navy-notice navy-notice-danger">{props.financialError} Os últimos valores carregados continuam visíveis. <button className="underline" onClick={props.onRetryFinance}>Tentar novamente</button></p>}
      {!!finance.synchronization?.failed && <p role="status" className="navy-notice">Algumas cobranças não puderam ser confirmadas no Asaas. Tente sincronizar novamente.</p>}
      <div className="navy-finance-overview">
        <div className="navy-finance-result"><span>Resultado do mês</span><strong data-negative={finance.result < 0}>{money(finance.result)}</strong><p>Recebido menos despesas</p><Link href="/financeiro">Acompanhar financeiro <ArrowUpRight size={16} /></Link></div>
        <dl className="navy-finance-values">{[{ label: "Recebido", value: finance.received, tone: "mint" }, { label: "A receber", value: finance.pending, tone: "neutral" }, { label: "Inadimplente", value: finance.overdue, tone: "coral" }, { label: "Despesas", value: finance.expenses, tone: "neutral" }].map(item => <div key={item.label} data-tone={item.tone}><dt><span className="navy-status-dot" />{item.label}</dt><dd>{money(item.value)}</dd></div>)}</dl>
      </div>
      {(finance.overdueClients.length > 0 || finance.upcomingCharges.length > 0) && <div className="navy-billing-grid">
        {finance.overdueClients.length > 0 && <div className="navy-panel"><div className="navy-panel-heading"><h3>Cobranças vencidas</h3><span className="navy-count navy-count-danger">{finance.overdueClients.length}</span></div><ul className="navy-billing-list">{finance.overdueClients.map(client => <li key={client.id}><Link href="/financeiro"><ClientIdentity client={client} wrap /><strong className="navy-danger-text">{money(client.amount)}</strong></Link></li>)}</ul></div>}
        {finance.upcomingCharges.length > 0 && <div className="navy-panel"><div className="navy-panel-heading"><h3>Próximos vencimentos</h3><span className="navy-count">{finance.upcomingCharges.length}</span></div><ul className="navy-billing-list">{finance.upcomingCharges.map(charge => <li key={charge.id}><Link href="/financeiro"><ClientIdentity client={charge.client} wrap /><span><strong>{money(charge.amount)}</strong><small>Vence {formatDateBR(charge.dueDate)}</small></span></Link></li>)}</ul></div>}
      </div>}
      <p className="navy-section-footnote" role={props.financialLoading ? "status" : undefined}>{props.financialLoading ? "Conferindo cobranças… os últimos valores carregados continuam visíveis." : "Os dados são atualizados automaticamente a cada minuto."}</p>
    </section>}
    </DashboardSection>}
    <DashboardSection title="Comercial" description="Pipeline, metas e conversões"><CommercialPanel /></DashboardSection>
  </div>;
}
