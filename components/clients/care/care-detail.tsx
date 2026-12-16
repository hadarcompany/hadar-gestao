"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ExternalLink, HeartHandshake, Loader2, Megaphone } from "lucide-react";
import { apiJson, buttonClass, ErrorNotice } from "@/components/workflows/controls";
import { lookupJson } from "@/lib/lookup-client";
import { INACTIVE_REASONS } from "@/lib/traffic/metrics";
import { RelationshipSection } from "./relationship-section";
import { TrafficSection } from "./traffic-section";
import { Pill, type CareDetail } from "./shared";

type Section = "relationship" | "traffic";

/** Full-screen client view with two sections: NPS/relationship and traffic. */
export function CareDetailScreen({ clientId, editable, initialSection = "traffic", onClose, onChanged, onOpenProfile }: {
  clientId: string; editable: boolean; initialSection?: Section;
  onClose: () => void; onChanged: () => void; onOpenProfile: (id: string) => void;
}) {
  const [detail, setDetail] = useState<CareDetail | null>(null);
  const [error, setError] = useState("");
  const [section, setSection] = useState<Section>(initialSection);
  const [users, setUsers] = useState<{ id: string; name: string }[]>([]);
  const changed = useRef(false);
  const container = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setError("");
    try { setDetail(await apiJson(`/api/clients/care/${clientId}`)); }
    catch (failure) { setError((failure as Error).message); }
  }, [clientId]);

  useEffect(() => { setDetail(null); void load(); }, [load]);
  useEffect(() => { lookupJson("/api/users").then(setUsers).catch(() => {}); }, []);
  const close = useCallback(() => { if (changed.current) onChanged(); onClose(); }, [onChanged, onClose]);
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    container.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !document.querySelector(".app-modal")) close(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener("keydown", onKey); };
  }, [close]);

  const update = (patch: Partial<CareDetail>) => { changed.current = true; setDetail(current => current ? { ...current, ...patch } : current); };
  // Pending checkpoints are computed by the server (status date, Tuesday/Friday rules).
  const refreshPending = () => void apiJson(`/api/clients/care/${clientId}`)
    .then((fresh: CareDetail) => setDetail(current => current ? { ...current, pending: fresh.pending } : current)).catch(() => {});
  const profile = detail?.profile;
  const reason = INACTIVE_REASONS.find(item => item.value === profile?.inactiveReason)?.label;
  const latestScore = detail?.scores[0];

  return <div ref={container} tabIndex={-1} role="dialog" aria-modal="true" aria-label={detail ? `Acompanhamento de ${detail.client.name}` : "Acompanhamento do cliente"} className="fixed inset-0 z-[90] overflow-y-auto bg-gray-50 focus:outline-none">
    <header className="sticky top-0 z-20 border-b border-gray-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
        <button type="button" onClick={close} className="inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-900"><ArrowLeft size={16} />Voltar</button>
        {detail && <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-gray-200 bg-gray-100 text-sm font-bold text-gray-600">
            {detail.client.logoUrl ? <img src={detail.client.logoUrl} alt="" className="h-full w-full object-cover" /> : detail.client.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0"><h2 className="truncate text-lg font-semibold text-gray-900">{detail.client.name}</h2>
            <div className="flex flex-wrap gap-1.5">
              {profile?.status === "ativo" ? <Pill tone="good">Tráfego ativo</Pill> : profile?.status === "inativo" ? <Pill tone={["sem_saldo", "falha_pagamento"].includes(profile.inactiveReason) ? "bad" : "muted"}>Inativo · {reason}</Pill> : <Pill tone="muted">Tráfego não informado</Pill>}
              {detail.pending.length > 0 && <Pill tone="warn">{detail.pending.length} medição(ões) pendente(s)</Pill>}
              {latestScore && <Pill tone="muted">NPS {latestScore.npsScore.toFixed(1)} · {String(latestScore.month).padStart(2, "0")}/{latestScore.year}</Pill>}
            </div>
          </div>
        </div>}
        <button type="button" className={`${buttonClass} ml-auto inline-flex items-center gap-2`} onClick={() => onOpenProfile(clientId)}><ExternalLink size={15} />Ficha do cliente</button>
      </div>
      <div className="mx-auto flex max-w-7xl gap-1 px-4 sm:px-6" role="tablist" aria-label="Seções do acompanhamento">
        {([["traffic", "Tráfego", Megaphone], ["relationship", "NPS e relacionamento", HeartHandshake]] as const).map(([key, label, Icon]) =>
          <button key={key} type="button" role="tab" aria-selected={section === key} onClick={() => setSection(key)}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${section === key ? "border-accent text-accent-dark" : "border-transparent text-gray-600 hover:text-gray-900"}`}>
            <Icon size={16} />{label}
          </button>)}
      </div>
    </header>
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <ErrorNotice error={error} />
      {error && <button type="button" className={buttonClass} onClick={() => void load()}>Tentar novamente</button>}
      {!detail && !error && <p role="status" className="flex items-center gap-2 py-24 text-sm text-gray-600"><Loader2 size={18} className="animate-spin" />Carregando acompanhamento…</p>}
      {detail && section === "traffic" && <TrafficSection key={`traffic-${detail.client.id}`} detail={detail} editable={editable} users={users}
        onProfile={profile => { update({ profile }); refreshPending(); }}
        onEntries={entries => { update({ entries }); refreshPending(); }}
        onOperation={operations => update({ operations })} />}
      {detail && section === "relationship" && <RelationshipSection key={`relationship-${detail.client.id}`} detail={detail} editable={editable}
        onScores={scores => update({ scores })} onOperation={operations => update({ operations })} />}
    </main>
  </div>;
}
