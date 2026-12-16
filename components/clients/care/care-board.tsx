"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronRight, ClipboardList, Gauge, HeartHandshake, Search } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { canEdit } from "@/lib/permissions";
import { apiJson, buttonClass, fieldClass, ErrorNotice } from "@/components/workflows/controls";
import { INACTIVE_REASONS, OBJECTIVES, slotLabel } from "@/lib/traffic/metrics";
import { LEVELS } from "@/lib/traffic/analysis";
import { CareDetailScreen } from "./care-detail";
import { Pill, healthLabel, healthTone } from "./shared";

interface CareClient {
  id: string; name: string; logoUrl: string | null;
  traffic: { status: string; inactiveReason: string; objective: string; ownerId: string | null; configured: boolean } | null;
  slots: { date: string; filled: boolean; due: boolean }[];
  pending: string[]; renewalAlert: boolean;
  latest: { slotDate: string; score: number | null; level: keyof typeof LEVELS | null } | null;
  nps: { churnAvg: number; qualityAvg: number; npsScore: number } | null;
  relationship: { follow: boolean; adsTemperature: string };
}
interface Summary { today: string; month: number; year: number; weekSlots: string[]; clients: CareClient[] }

const FILTERS = [
  ["all", "Todos"], ["pending", "Métricas pendentes"], ["renewal", "Alerta de saldo"], ["active", "Tráfego ativo"], ["no-nps", "Sem NPS no mês"], ["follow", "Acompanhar relacionamento"],
] as const;
type Filter = (typeof FILTERS)[number][0];

function Stat({ icon: Icon, label, value, hint, tone = "text-gray-900" }: { icon: typeof Gauge; label: string; value: string; hint: string; tone?: string }) {
  return <div className="rounded-2xl border border-gray-200 bg-white p-4">
    <div className="flex items-center justify-between text-sm font-medium text-gray-600">{label}<Icon size={18} className="text-gray-400" /></div>
    <p className={`mt-2 text-3xl font-bold tabular-nums ${tone}`}>{value}</p>
    <p className="mt-1 text-xs text-gray-500">{hint}</p>
  </div>;
}

/** Hadar: one list for traffic, NPS and relationship; each client opens full screen. */
export function ClientCareBoard({ onOpenProfile }: { onOpenProfile: (id: string) => void }) {
  const { user } = useAuth();
  const editable = !!user && canEdit(user, "clientes");
  const [data, setData] = useState<Summary | null>(null), [error, setError] = useState("");
  const [search, setSearch] = useState(""), [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setData(await apiJson("/api/clients/care")); setError(""); }
    catch (failure) { setError((failure as Error).message); }
  }, []);
  useEffect(() => {
    void load();
    const requested = new URLSearchParams(window.location.search).get("client");
    if (requested) setOpenId(requested);
  }, [load]);

  const open = (id: string | null) => {
    setOpenId(id);
    const url = new URL(window.location.href);
    if (id) { url.searchParams.set("view", "traffic"); url.searchParams.set("client", id); } else url.searchParams.delete("client");
    window.history.replaceState(null, "", url);
  };

  const clients = data?.clients || [];
  const visible = useMemo(() => clients.filter(client => {
    if (!client.name.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR"))) return false;
    if (filter === "pending") return client.pending.length > 0;
    if (filter === "renewal") return client.renewalAlert;
    if (filter === "active") return client.traffic?.status === "ativo";
    if (filter === "no-nps") return !client.nps;
    if (filter === "follow") return client.relationship.follow;
    return true;
  }).sort((a, b) => Number(b.renewalAlert) - Number(a.renewalAlert) || b.pending.length - a.pending.length || a.name.localeCompare(b.name, "pt-BR")), [clients, search, filter]);

  const scored = clients.filter(client => client.nps);
  const avgNps = scored.length ? scored.reduce((sum, client) => sum + client.nps!.npsScore, 0) / scored.length : null;
  const quality = clients.filter(client => client.traffic?.status === "ativo" && client.latest?.score != null);
  const avgQuality = quality.length ? Math.round(quality.reduce((sum, client) => sum + client.latest!.score!, 0) / quality.length) : null;
  const pending = clients.filter(client => client.pending.length).length;
  const renewal = clients.filter(client => client.renewalAlert).length;
  const monthLabel = data ? new Date(Date.UTC(data.year, data.month - 1, 1)).toLocaleString("pt-BR", { month: "long", timeZone: "UTC" }) : "";

  return <section className="space-y-5">
    <div><h2 className="text-lg font-semibold text-gray-900">Tráfego, NPS e relacionamento</h2>
      <p className="mt-1 text-sm text-gray-600">Clique em um cliente para abrir o acompanhamento completo. As métricas de tráfego são preenchidas toda terça e sexta.</p></div>

    {data && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat icon={ClipboardList} label="Métricas pendentes" value={String(pending)} hint={`Semana: ${data.weekSlots.map(slotLabel).join(" e ")}`} tone={pending ? "text-amber-700" : "text-emerald-700"} />
      <Stat icon={AlertTriangle} label="Alertas de saldo" value={String(renewal)} hint="Anúncios parados por saldo ou pagamento" tone={renewal ? "text-red-700" : "text-gray-900"} />
      <Stat icon={Gauge} label="Qualidade média do tráfego" value={avgQuality === null ? "—" : String(avgQuality)} hint={`${quality.length} cliente(s) ativo(s) com medição`} />
      <Stat icon={HeartHandshake} label={`NPS médio de ${monthLabel}`} value={avgNps === null ? "—" : avgNps.toFixed(1)} hint={`${scored.length} de ${clients.length} cliente(s) avaliados`} />
    </div>}

    <div className="flex flex-wrap items-center gap-3">
      <label className="relative block w-full sm:w-72"><span className="sr-only">Buscar cliente</span>
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input className={`${fieldClass} pl-9`} placeholder="Buscar cliente" value={search} onChange={e => setSearch(e.target.value)} /></label>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtros">{FILTERS.map(([key, label]) =>
        <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${filter === key ? "border-accent bg-accent/10 text-accent-dark" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"}`}>{label}</button>)}</div>
    </div>

    <ErrorNotice error={error} />
    {error && <button type="button" className={buttonClass} onClick={() => void load()}>Recarregar</button>}
    {!data && !error && <p role="status" className="py-12 text-sm text-gray-600">Carregando clientes…</p>}

    {data && <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white">
      {visible.map(client => {
        const traffic = client.traffic;
        const reason = INACTIVE_REASONS.find(item => item.value === traffic?.inactiveReason)?.label;
        const objective = OBJECTIVES.find(item => item.value === traffic?.objective)?.label;
        return <li key={client.id}>
          <button type="button" onClick={() => open(client.id)} className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3 text-left hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none md:grid-cols-[auto_minmax(10rem,1.4fr)_minmax(9rem,1fr)_minmax(9rem,1fr)_minmax(7rem,0.8fr)_minmax(7rem,0.8fr)_auto]">
            <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-gray-200 bg-gray-100 text-xs font-bold text-gray-600">
              {client.logoUrl ? <img src={client.logoUrl} alt="" className="h-full w-full object-cover" /> : client.name.charAt(0).toUpperCase()}
            </span>
            <span className="min-w-0"><span className="block truncate font-medium text-gray-900">{client.name}</span>
              <span className="block truncate text-xs text-gray-500">{traffic?.status === "ativo" ? objective || "Objetivo não informado" : traffic?.status === "inativo" ? reason : "Tráfego não informado"}</span></span>
            <span className="col-span-3 col-start-2 flex flex-wrap gap-1.5 md:col-span-1 md:col-start-auto">
              {client.renewalAlert && <Pill tone="bad"><AlertTriangle size={12} />Renovar pagamento</Pill>}
              {traffic?.status === "ativo" ? <Pill tone="good">Ativo</Pill> : traffic?.status === "inativo" ? <Pill tone="muted">Inativo</Pill> : <Pill tone="muted">Sem status</Pill>}
              {traffic?.status === "ativo" && !traffic.configured && <Pill tone="warn">Montar tabela</Pill>}
            </span>
            <span className="col-span-3 col-start-2 flex flex-wrap gap-1.5 md:col-span-1 md:col-start-auto" aria-label="Medições da semana">
              {traffic?.status === "ativo" ? client.slots.map(slot => <Pill key={slot.date} tone={slot.filled ? "good" : slot.due ? "warn" : "muted"} title={slot.filled ? "Preenchida" : slot.due ? "Pendente" : "Ainda não chegou"}>{slotLabel(slot.date).split(" ")[0]} {slot.filled ? "✓" : slot.due ? "!" : "·"}</Pill>) : <span className="text-xs text-gray-400">—</span>}
              {client.pending.some(slot => slot < data.weekSlots[0]) && <Pill tone="bad">Atrasada</Pill>}
            </span>
            <span className="col-start-2 md:col-start-auto">{client.latest?.level ? <Pill tone={LEVELS[client.latest.level].tone} title={`Última medição: ${slotLabel(client.latest.slotDate)}`}>Tráfego {client.latest.score}</Pill> : <span className="text-xs text-gray-400">Sem medição</span>}</span>
            <span>{client.nps ? <Pill tone={healthTone(client.nps.churnAvg)} title={`Churn ${client.nps.churnAvg} · Qualidade ${client.nps.qualityAvg}`}>NPS {client.nps.npsScore.toFixed(1)} · {healthLabel(client.nps.churnAvg)}</Pill> : <span className="text-xs text-gray-400">Sem NPS</span>}</span>
            <ChevronRight size={18} className="row-start-1 col-start-3 text-gray-400 md:col-start-auto md:row-start-auto" aria-hidden="true" />
          </button>
        </li>;
      })}
      {!visible.length && <li className="p-8 text-center text-sm text-gray-600">{clients.length ? "Nenhum cliente neste filtro." : "Nenhum cliente ativo."}</li>}
    </ul>}

    {openId && <CareDetailScreen clientId={openId} editable={editable} onClose={() => open(null)} onChanged={() => void load()} onOpenProfile={onOpenProfile} />}
  </section>;
}
