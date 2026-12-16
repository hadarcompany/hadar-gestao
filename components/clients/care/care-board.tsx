"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { canEdit } from "@/lib/permissions";
import { apiJson, ErrorNotice } from "@/components/workflows/controls";
import { INACTIVE_REASONS, objectiveLabel, slotLabel } from "@/lib/traffic/metrics";
import type { Level, Tone } from "@/lib/traffic/analysis";
import { CareDetailScreen } from "./care-detail";
import { Avatar, Dot, ScoreRing, Segmented, Sparkline, heading, healthTone, label, quietButton, scoreTone } from "./shared";

interface CareClient {
  id: string; name: string; logoUrl: string | null;
  traffic: { status: string; inactiveReason: string; ownerId: string | null; campaigns: { name: string; objective: string }[]; configured: boolean } | null;
  slots: { date: string; filled: boolean; due: boolean }[];
  pending: string[]; renewalAlert: boolean;
  latest: { slotDate: string; score: number | null; level: Level | null } | null;
  history: { slotDate: string; score: number | null }[];
  nps: { churnAvg: number; qualityAvg: number; npsScore: number } | null;
  relationship: { follow: boolean };
}
interface Summary { today: string; month: number; year: number; weekSlots: string[]; clients: CareClient[] }
type Group = "attention" | "ok" | "unset" | "inactive";
type Filter = "all" | "attention" | "active" | "inactive";

/** Why a client needs attention, most urgent first. */
function attention(client: CareClient): { tone: Tone; text: string }[] {
  const reasons: { tone: Tone; text: string }[] = [];
  if (client.renewalAlert) reasons.push({ tone: "warn", text: client.traffic?.status === "inativo" ? `${INACTIVE_REASONS.find(item => item.value === client.traffic?.inactiveReason)?.label} · avisar cliente` : "Créditos vencidos" });
  if (client.pending.length) reasons.push({ tone: "warn", text: client.pending.length === 1 ? `${slotLabel(client.pending[0])} pendente` : `${client.pending.length} medições pendentes` });
  if (client.traffic?.status === "ativo" && !client.traffic.configured) reasons.push({ tone: "info", text: "Criar campanha" });
  if (client.traffic?.status === "ativo" && (client.latest?.level === "critico" || client.latest?.level === "atencao")) reasons.push({ tone: client.latest.level === "critico" ? "bad" : "warn", text: client.latest.level === "critico" ? "Tráfego crítico" : "Tráfego em atenção" });
  if (client.nps && client.nps.churnAvg < 2.5) reasons.push({ tone: "bad", text: "Risco de churn" });
  if (client.relationship.follow) reasons.push({ tone: "info", text: "Acompanhar relacionamento" });
  return reasons;
}
function groupOf(client: CareClient, reasons: unknown[]): Group {
  if (reasons.length) return "attention";
  if (client.traffic?.status === "inativo") return "inactive";
  if (client.traffic?.status === "ativo") return "ok";
  return "unset";
}
const GROUPS: { key: Group; title: string }[] = [
  { key: "attention", title: "Precisa de atenção" }, { key: "ok", title: "Em dia" }, { key: "unset", title: "Sem status de tráfego" }, { key: "inactive", title: "Tráfego inativo" },
];

function Row({ client, reasons, onOpen }: { client: CareClient; reasons: { tone: Tone; text: string }[]; onOpen: () => void }) {
  const traffic = client.traffic, active = traffic?.status === "ativo", inactive = traffic?.status === "inativo";
  const subtitle = active ? (traffic.campaigns.length ? traffic.campaigns.map(campaign => campaign.name || objectiveLabel(campaign.objective)).join(" · ") : "Sem campanhas")
    : inactive ? INACTIVE_REASONS.find(item => item.value === traffic.inactiveReason)?.label : "Tráfego não informado";
  return <li>
    <button type="button" onClick={onOpen} className="group flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none active:bg-gray-100 sm:px-5">
      <Avatar name={client.name} src={client.logoUrl} size={40} />
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[15px] font-medium ${inactive && !reasons.length ? "text-gray-500" : "text-gray-900"}`}>{client.name}</span>
        {reasons.length ? <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">{reasons.slice(0, 2).map(reason => <Dot key={reason.text} tone={reason.tone}>{reason.text}</Dot>)}{reasons.length > 2 && <span className="text-xs text-gray-400">+{reasons.length - 2}</span>}</span>
          : <span className="mt-0.5 block truncate text-[13px] text-gray-500">{subtitle}</span>}
      </span>
      {active && <span className="hidden md:block"><Sparkline values={client.history.map(point => point.score)} width={84} height={28} tone={scoreTone(client.latest?.score)} /></span>}
      {active && <span className="flex flex-col items-center gap-0.5"><ScoreRing score={client.latest?.score ?? null} size={38} stroke={3.5} /><span className="text-[10px] text-gray-400">tráfego</span></span>}
      <span className="hidden w-14 flex-col items-end sm:flex">
        {client.nps ? <><span className={`text-[15px] font-semibold tabular-nums ${heading} ${healthTone(client.nps.churnAvg) === "bad" ? "text-red-700" : "text-gray-900"}`}>{client.nps.npsScore.toFixed(1)}</span><span className="text-[10px] text-gray-400">NPS</span></>
          : <span className="text-[11px] text-gray-400">sem NPS</span>}
      </span>
      <ChevronRight size={18} className="shrink-0 text-gray-300 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
    </button>
  </li>;
}

/** Hadar: one list for traffic, NPS and relationship; each client opens full screen. */
export function ClientCareBoard({ onOpenProfile }: { onOpenProfile: (id: string) => void }) {
  const { user } = useAuth();
  const editable = !!user && canEdit(user, "clientes");
  const [data, setData] = useState<Summary | null>(null), [error, setError] = useState("");
  const [search, setSearch] = useState(""), [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);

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

  const rows = useMemo(() => (data?.clients || []).map(client => { const reasons = attention(client); return { client, reasons, group: groupOf(client, reasons) }; }), [data]);
  const counts = { attention: rows.filter(row => row.group === "attention").length, active: rows.filter(row => row.client.traffic?.status === "ativo").length, inactive: rows.filter(row => row.client.traffic?.status === "inativo").length };
  const visible = rows.filter(({ client, group }) => {
    if (!client.name.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR"))) return false;
    if (filter === "attention") return group === "attention";
    if (filter === "active") return client.traffic?.status === "ativo";
    if (filter === "inactive") return client.traffic?.status === "inativo";
    return true;
  });
  const urgency = (row: (typeof rows)[number]) => row.reasons.reduce((sum, reason) => sum + (reason.tone === "bad" ? 3 : reason.tone === "warn" ? 2 : 1), 0);

  const scored = rows.filter(row => row.client.nps);
  const avgNps = scored.length ? scored.reduce((sum, row) => sum + row.client.nps!.npsScore, 0) / scored.length : null;
  const quality = rows.filter(row => row.client.traffic?.status === "ativo" && row.client.latest?.score != null);
  const avgQuality = quality.length ? Math.round(quality.reduce((sum, row) => sum + row.client.latest!.score!, 0) / quality.length) : null;
  const monthLabel = data ? new Date(Date.UTC(data.year, data.month - 1, 1)).toLocaleString("pt-BR", { month: "long", timeZone: "UTC" }) : "";

  return <section className="space-y-6">
    {/* Summary */}
    {data && <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[18px] border border-gray-200/70 bg-gray-200/70 lg:grid-cols-4">
      <div className="bg-white p-5"><p className={label}>Precisam de atenção</p>
        <p className={`mt-2 text-[30px] font-semibold leading-none tabular-nums ${heading} ${counts.attention ? "text-amber-700" : "text-gray-900"}`}>{counts.attention}</p>
        <p className="mt-2 text-xs text-gray-500">Semana: {data.weekSlots.map(slot => slotLabel(slot).split(" ")[0].toLowerCase()).join(" e ")}</p></div>
      <div className="flex items-center gap-4 bg-white p-5"><ScoreRing score={avgQuality} size={56} stroke={5} />
        <div><p className={label}>Qualidade do tráfego</p><p className="mt-1 text-xs text-gray-500">{quality.length} de {counts.active} ativos medidos</p></div></div>
      <div className="flex items-center gap-4 bg-white p-5"><ScoreRing score={avgNps === null ? null : Math.round(avgNps * 20)} size={56} stroke={5} />
        <div><p className={label}>NPS de {monthLabel}</p><p className={`mt-0.5 text-lg font-semibold tabular-nums text-gray-900 ${heading}`}>{avgNps === null ? "–" : avgNps.toFixed(1)}<span className="text-xs font-normal text-gray-400"> /5</span></p>
          <p className="text-xs text-gray-500">{scored.length} de {rows.length} avaliados</p></div></div>
      <div className="bg-white p-5"><p className={label}>Tráfego ativo</p>
        <p className={`mt-2 text-[30px] font-semibold leading-none tabular-nums text-gray-900 ${heading}`}>{counts.active}<span className="text-base font-normal text-gray-400"> /{rows.length}</span></p>
        <p className="mt-2 text-xs text-gray-500">{counts.inactive} inativo{counts.inactive === 1 ? "" : "s"}</p></div>
    </div>}

    <div className="flex flex-wrap items-center justify-between gap-3">
      <Segmented label="Filtrar clientes" value={filter} onChange={setFilter} options={[
        { value: "all", label: "Todos" }, { value: "attention", label: "Atenção", count: counts.attention }, { value: "active", label: "Ativos", count: counts.active }, { value: "inactive", label: "Inativos", count: counts.inactive },
      ]} />
      <label className="relative block w-full sm:w-64"><span className="sr-only">Buscar cliente</span>
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input className="h-9 w-full rounded-xl border-0 bg-gray-100 pl-9 pr-3 text-[13px] text-gray-900 placeholder:text-gray-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-accent/40" placeholder="Buscar" value={search} onChange={e => setSearch(e.target.value)} /></label>
    </div>

    <ErrorNotice error={error} />
    {error && <button type="button" className={quietButton} onClick={() => void load()}>Tentar novamente</button>}
    {!data && !error && <div role="status" aria-busy="true" className="space-y-3">{[0, 1, 2, 3, 4].map(index => <div key={index} className="h-16 animate-pulse rounded-2xl bg-gray-200/60" />)}<span className="sr-only">Carregando clientes…</span></div>}

    {data && GROUPS.map(({ key, title }) => {
      const items = visible.filter(row => row.group === key).sort((a, b) => key === "attention" ? urgency(b) - urgency(a) || a.client.name.localeCompare(b.client.name, "pt-BR") : a.client.name.localeCompare(b.client.name, "pt-BR"));
      if (!items.length) return null;
      const collapsible = key === "inactive" && filter !== "inactive" && !search;
      const expanded = !collapsible || showInactive;
      return <div key={key}>
        <div className="mb-2 flex items-center justify-between px-1">
          {collapsible ? <button type="button" aria-expanded={expanded} onClick={() => setShowInactive(!showInactive)} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-gray-500 hover:text-gray-900">
            {title}<span className="tabular-nums text-gray-400">{items.length}</span><ChevronDown size={14} className={`transition-transform ${expanded ? "rotate-180" : ""}`} /></button>
            : <h3 className="inline-flex items-center gap-2 text-[13px] font-medium text-gray-500">{key === "attention" && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />}{title}<span className="tabular-nums text-gray-400">{items.length}</span></h3>}
        </div>
        {expanded && <ul className="divide-y divide-gray-100 overflow-hidden rounded-[18px] border border-gray-200/70 bg-white">
          {items.map(row => <Row key={row.client.id} client={row.client} reasons={row.reasons} onOpen={() => open(row.client.id)} />)}
        </ul>}
      </div>;
    })}
    {data && !visible.length && <p className="rounded-[18px] border border-dashed border-gray-300 p-10 text-center text-[13px] text-gray-500">{rows.length ? "Nenhum cliente encontrado." : "Nenhum cliente ativo."}</p>}

    {openId && <CareDetailScreen clientId={openId} editable={editable}
      initialSection={rows.find(row => row.client.id === openId)?.client.traffic?.status === "inativo" && !rows.find(row => row.client.id === openId)?.client.renewalAlert ? "relationship" : "traffic"}
      onClose={() => open(null)} onChanged={() => void load()} onOpenProfile={onOpenProfile} />}
  </section>;
}
