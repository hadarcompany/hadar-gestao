"use client";
import { BrandLoading } from "@/components/brand/loading-screen";
import { useBrand } from "@/contexts/brand-context";
import { NavyDashboard } from "@/components/dashboard/navy-dashboard";
import type { DashboardData } from "@/lib/dashboard-types";

import { lookupJson } from "@/lib/lookup-client";

import { ClientIdentity } from "@/components/clients/client-identity";
import Link from "next/link";
import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/contexts/auth-context";
import { TaskRow } from "@/components/tasks/task-row";
import { TaskDetailModal } from "@/components/tasks/task-detail-modal";
import { CreateTaskModal } from "@/components/tasks/create-task-modal";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { CommercialPanel } from "@/components/dashboard/commercial-panel";
import { getCurrentWeekRange, formatDateBR, formatDayMonthBR } from "@/lib/dates";
import { type TaskData } from "@/lib/types";
import { readDashboardResponse, readDashboardFinanceResponse } from "@/lib/dashboard-response";
import { canView } from "@/lib/permissions";
import { ClipboardList, Clock, AlertTriangle, CheckCircle2, Loader2, ArrowUpRight, CircleDollarSign, Wallet, TrendingUp, RefreshCw } from "lucide-react";

function currency(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function currentWeekAsRange() {
  const { start, end } = getCurrentWeekRange();
  return { from: start, to: end };
}

export default function DashboardPage() {
  const brand = useBrand();
  const { user } = useAuth();
  const [range, setRange] = useState(currentWeekAsRange());
  const [isCustom, setIsCustom] = useState(false);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const financialVisible = !!user && canView(user, "financeiro");
  const [financialSummary, setFinancialSummary] = useState<DashboardData["financialSummary"]>(null);
  const [financialLoading, setFinancialLoading] = useState(true);
  const [financialError, setFinancialError] = useState("");
  const [users, setUsers] = useState<{ id: string; name: string; image?: string | null }[]>([]);
  const [clients, setClients] = useState<{ id: string; name: string; image?: string | null }[]>([]);
  const [selectedTask, setSelectedTask] = useState<TaskData | null>(null);
  const [creatingTask, setCreatingTask] = useState(false);
  const lookupTaskId = brand === "hadar" ? selectedTask?.id : null;
  const defaultRangeRef = useRef(range);
  const [refreshError,setRefreshError]=useState('');
  const [financeSyncing,setFinanceSyncing]=useState(false);
  const [syncNotice,setSyncNotice]=useState('');
  const fetchSequence=useRef(0),fetching=useRef(false);
  const financeSequence = useRef(0), financeFetching = useRef(false);

  const fetchData = useCallback(async (from: string, to: string,background=false) => {
    if(background && fetching.current)return;
    const sequence=++fetchSequence.current;fetching.current=true;
    if(!background)setLoading(true);
    try {
      const res = await fetch(`/api/dashboard?from=${from}&to=${to}${brand === "hadar" ? "&section=operation" : ""}`, { cache: "no-store" });
      const next=await readDashboardResponse<DashboardData>(res);if(sequence===fetchSequence.current){setData(next);setRefreshError('');}
    }catch(e){if(sequence===fetchSequence.current)setRefreshError((e as Error).message);
    } finally {
      if(sequence===fetchSequence.current){fetching.current=false;setLoading(false);}
    }
  }, [brand]);

  const fetchFinance = useCallback(async (background = false) => {
    if (brand !== "hadar" || !financialVisible || background && financeFetching.current) return;
    const sequence = ++financeSequence.current;
    financeFetching.current = true;
    setFinancialLoading(true);
    try {
      const res = await fetch("/api/dashboard?section=finance", { cache: "no-store" });
      const next = await readDashboardFinanceResponse<{ financialSummary: DashboardData["financialSummary"] }>(res);
      if (sequence === financeSequence.current) { setFinancialSummary(next.financialSummary); setFinancialError(""); }
    } catch (error) {
      if (sequence === financeSequence.current) setFinancialError((error as Error).message);
    } finally {
      if (sequence === financeSequence.current) { financeFetching.current = false; setFinancialLoading(false); }
    }
  }, [brand, financialVisible]);

  useEffect(() => {
    // Navy needs these selectors only when task details are opened.
    if (brand === "hadar" && !lookupTaskId && !creatingTask) return;
    lookupJson("/api/users").then(setUsers);
    lookupJson("/api/clients?view=lookup").then((d) => setClients(d.map((c: { id: string; name: string }) => ({ id: c.id, name: c.name }))));
  }, [brand, lookupTaskId, creatingTask]);

  useEffect(() => { fetchData(range.from, range.to); }, [range, fetchData]);
  useEffect(() => { void fetchFinance(); }, [fetchFinance]);
  useEffect(()=>{
    const refresh=()=>{if(document.visibilityState==='visible'){void fetchData(range.from,range.to,true);void fetchFinance(true);}};
    const timer=setInterval(refresh,60000);
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('focus',refresh);
    return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('focus',refresh);};
  },[range.from,range.to,fetchData,fetchFinance]);
  async function syncFinance(){
    setFinanceSyncing(true);setSyncNotice('');
    try{
      const response=await fetch('/api/asaas/reconcile',{method:'POST'}),result=await response.json();
      if(!response.ok||!result.configured)throw Error(result.error||'Configure a integração do Asaas antes de sincronizar.');
      setSyncNotice(result.failed?`${result.failed} cobranças não puderam ser conferidas agora. O histórico foi preservado.`:result.remaining?`${result.checked} cobranças conferidas. Ainda há ${result.remaining} para os próximos ciclos.`:'Cobranças conferidas com o Asaas.');
      if (brand === "hadar") await fetchFinance();
      else await fetchData(range.from,range.to);
    }catch(e){setSyncNotice((e as Error).message);}finally{setFinanceSyncing(false);}
  }

  // Mantém a semana padrão sempre atualizada enquanto a tela fica aberta (ex: virada de segunda-feira),
  // mas só quando o usuário não estiver com um intervalo personalizado selecionado.
  useEffect(() => {
    const id = setInterval(() => {
      const fresh = currentWeekAsRange();
      if (!isCustom && (fresh.from !== defaultRangeRef.current.from || fresh.to !== defaultRangeRef.current.to)) {
        defaultRangeRef.current = fresh;
        setRange(fresh);
      }
    }, 5 * 60 * 1000);
    return () => clearInterval(id);
  }, [isCustom]);

  function handleRangeChange(from: string, to: string) {
    setIsCustom(true);
    setRange({ from, to });
  }

  function resetToCurrentWeek() {
    const fresh = currentWeekAsRange();
    defaultRangeRef.current = fresh;
    setIsCustom(false);
    setRange(fresh);
  }

  function handleRowUpdated(updated: TaskData) {
    setSelectedTask((current) => current?.id === updated.id ? updated : current);
    setData((prev) => (prev ? { ...prev, nextDeliveries: prev.nextDeliveries.map((t) => (t.id === updated.id ? updated : t)) } : prev));
  }

  const stats = data?.stats;
  const statCards = [
    { label: "A Fazer", value: stats?.pending ?? 0, icon: ClipboardList, color: "text-gray-600", bg: "bg-gray-100" },
    { label: "Em Andamento", value: stats?.inProgress ?? 0, icon: Clock, color: "text-blue-600", bg: "bg-blue-500/10" },
    { label: "Atrasadas", value: stats?.overdue ?? 0, icon: AlertTriangle, color: "text-accent", bg: "bg-accent/10" },
    { label: "Concluídas no período", value: stats?.completedInRange ?? 0, icon: CheckCircle2, color: "text-emerald-600", bg: "bg-emerald-500/10" },
  ];

  const taskModal = <TaskDetailModal open={!!selectedTask} onClose={() => setSelectedTask(null)} task={selectedTask}
    onAttachmentsChanged={() => fetchData(range.from, range.to)} onUpdated={() => { fetchData(range.from, range.to); setSelectedTask(null); }}
    onTaskChanged={handleRowUpdated} users={users} clients={clients} />;
  if (brand === "hadar") return <><NavyDashboard data={data} loading={loading} range={range} isCustom={isCustom}
    financialSummary={financialSummary} financialVisible={financialVisible} financialLoading={financialLoading} financialError={financialError} onRetryFinance={() => void fetchFinance()}
    onRangeChange={handleRangeChange} onResetRange={resetToCurrentWeek} refreshError={refreshError}
    financeSyncing={financeSyncing} syncNotice={syncNotice} onSyncFinance={() => void syncFinance()}
    onOpenTask={setSelectedTask} onTaskUpdated={handleRowUpdated} onNewTask={() => setCreatingTask(true)} />{taskModal}
    {creatingTask && <CreateTaskModal open onClose={() => setCreatingTask(false)} onCreated={() => fetchData(range.from, range.to)} users={users} clients={clients} />}
  </>;

  return (
    <div className="min-h-screen bg-transparent w-full">
      <h1 className="text-xl font-bold text-gray-900 tracking-tight mb-5">
        Dashboard <span className="text-gray-400 font-normal text-sm">· {user?.name?.split(" ")[0] ?? ""}</span>
      </h1>
      {refreshError&&<p role="alert" className="mb-4 text-sm text-red-700">{refreshError}</p>}

      {data?.financialSummary && (
        <section className="mb-5 rounded-xl border border-gray-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-gray-800">Resumo financeiro</h2>
              <p className="text-[11px] text-gray-500">Mês atual · Asaas e competência ajustada · atualização automática a cada minuto</p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-3">
              {(user?.role==='ADMIN'||user?.permissions?.financeiro==='edit')&&<button type="button" onClick={()=>void syncFinance()} disabled={financeSyncing} className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"><RefreshCw size={13} className={financeSyncing?'animate-spin':''}/>{financeSyncing?'Sincronizando…':'Sincronizar Asaas'}</button>}
              <Link href="/financeiro" className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:text-accent-dark">Ver financeiro <ArrowUpRight size={13} /></Link>
            </div>
          </div>
          {syncNotice&&<p role="status" className="mb-3 text-xs text-gray-600">{syncNotice}</p>}
          {!!data.financialSummary.synchronization?.failed&&<p role="status" className="mb-3 text-xs text-amber-800">Algumas cobranças não puderam ser confirmadas no Asaas. Os valores podem estar desatualizados; tente sincronizar novamente.</p>}
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
            {[
              { label: "Recebido", value: data.financialSummary.received, icon: CircleDollarSign, color: "text-emerald-600", bg: "bg-emerald-50" },
              { label: "A receber", value: data.financialSummary.pending, icon: Clock, color: "text-amber-600", bg: "bg-amber-50" },
              { label: "Inadimplente", value: data.financialSummary.overdue, icon: AlertTriangle, color: "text-red-600", bg: "bg-red-50" },
              { label: "Despesas", value: data.financialSummary.expenses, icon: Wallet, color: "text-gray-600", bg: "bg-gray-100" },
              { label: "Resultado", value: data.financialSummary.result, icon: TrendingUp, color: data.financialSummary.result >= 0 ? "text-blue-600" : "text-red-600", bg: data.financialSummary.result >= 0 ? "bg-blue-50" : "bg-red-50" },
            ].map((card) => (
              <div key={card.label} className="flex min-w-0 items-center gap-3 rounded-xl border border-gray-100 px-3 py-3">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${card.bg}`}><card.icon size={16} className={card.color} /></span>
                <span className="min-w-0"><span className={`block truncate text-base font-bold ${card.color}`}>{currency(card.value)}</span><span className="block text-[11px] text-gray-400">{card.label}</span></span>
              </div>
            ))}
          </div>
          {data.financialSummary.overdueClients.length > 0 && (
            <div className="mt-4 border-t border-gray-100 pt-3">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-red-500">Clientes com cobrança vencida</p>
              <div className="flex flex-wrap gap-2">
                {data.financialSummary.overdueClients.map((client) => (
                  <Link key={client.id} href="/financeiro" className="flex min-w-[210px] items-center justify-between gap-3 rounded-lg border border-red-100 bg-red-50/50 px-3 py-2 text-xs hover:border-red-200">
                    <ClientIdentity client={client} />
                    <span className="shrink-0 font-bold text-red-600">{currency(client.amount)}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
          {data.financialSummary.upcomingCharges.length > 0 && (
            <div className="mt-4 border-t border-gray-100 pt-3">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-amber-600">Próximas cobranças a vencer</p>
              <div className="flex flex-wrap gap-2">
                {data.financialSummary.upcomingCharges.map((charge) => (
                  <Link key={charge.id} href="/financeiro" className="flex min-w-[245px] items-center justify-between gap-3 rounded-lg border border-amber-100 bg-amber-50/50 px-3 py-2 text-xs hover:border-amber-200">
                    <ClientIdentity client={charge.client} />
                    <span className="shrink-0 text-right">
                      <span className="block font-bold text-amber-700">{currency(charge.amount)}</span>
                      <span className="block text-[10px] text-amber-600">vence {formatDateBR(charge.dueDate)}</span>
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      <CommercialPanel />

      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-sm font-semibold text-gray-800">Operação</h2>
        <DateRangePicker from={range.from} to={range.to} isCustom={isCustom} onChange={handleRangeChange} onResetToCurrentWeek={resetToCurrentWeek} />
      </div>

      {/* KPIs — compactos, uma linha */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        {statCards.map((card) => (
          <div key={card.label} className="bg-white border border-gray-200 rounded-xl px-4 py-3 flex items-center gap-3">
            <div className={`w-9 h-9 rounded-lg ${card.bg} flex items-center justify-center shrink-0`}>
              <card.icon size={16} className={card.color} />
            </div>
            <div className="min-w-0">
              <p className="text-xl font-bold text-gray-900 leading-tight">{card.value}</p>
              <p className="text-[11px] text-gray-400 truncate">{card.label}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        {/* Lista de tarefas — prioridade visual */}
        <div className="lg:col-span-3 bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-100">
            <h2 className="text-sm font-semibold text-gray-800">Entregas no período selecionado</h2>
            {loading && <BrandLoading label="Carregando painel…"><Loader2 size={14} className="animate-spin text-accent" /></BrandLoading>}
          </div>
          {!loading && data?.nextDeliveries.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-10">Nenhuma entrega prevista neste período.</p>
          ) : (
            <div>
              {data?.nextDeliveries.map((t) => (
                <TaskRow key={t.id} task={t} users={users} onUpdated={handleRowUpdated} onOpenDetail={setSelectedTask} />
              ))}
            </div>
          )}
        </div>

        {/* Renovações — secundário, sem destaque visual grande */}
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Renovações (30 dias)</h2>
            <ArrowUpRight size={13} className="text-gray-300" />
          </div>
          {data?.upcomingRenewals && data.upcomingRenewals.length > 0 ? (
            <div className="space-y-2.5">
              {data.upcomingRenewals.map((r) => (
                <div key={r.id} className="flex items-center justify-between text-xs">
                  <span className="text-gray-600 truncate"><ClientIdentity client={r} /></span>
                  <span className="text-gray-400 shrink-0 ml-2">{formatDayMonthBR(r.renewalDate)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-gray-400">Nenhuma renovação próxima.</p>
          )}
        </div>
      </div>

      {taskModal}
    </div>
  );
}
