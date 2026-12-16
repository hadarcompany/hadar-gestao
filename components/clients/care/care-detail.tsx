"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ExternalLink } from "lucide-react";
import { apiJson, ErrorNotice } from "@/components/workflows/controls";
import { lookupJson } from "@/lib/lookup-client";
import { INACTIVE_REASONS, RENEWAL_REASONS } from "@/lib/traffic/metrics";
import { RelationshipSection } from "./relationship-section";
import { TrafficSection } from "./traffic-section";
import { Avatar, Dot, Segmented, heading, quietButton, type CareDetail } from "./shared";

type Section = "relationship" | "traffic";

/** Full-screen client view with two sections: traffic and NPS/relationship. */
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

  return <div ref={container} tabIndex={-1} role="dialog" aria-modal="true" aria-label={detail ? `Acompanhamento de ${detail.client.name}` : "Acompanhamento do cliente"}
    className="fixed inset-0 z-[90] overflow-y-auto bg-[rgb(var(--gray-50))] focus:outline-none animate-in fade-in duration-200">
    <header className="sticky top-0 z-20 border-b border-gray-200/70 bg-white/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2.5 sm:px-8">
        <button type="button" onClick={close} className={`${quietButton} -ml-2 text-accent-dark`}><ChevronLeft size={18} />Clientes</button>
        <div className="ml-auto"><button type="button" className={quietButton} onClick={() => onOpenProfile(clientId)}><ExternalLink size={15} />Ficha do cliente</button></div>
      </div>
    </header>
    <main className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-8">
      {detail && <div className="mb-8 flex flex-wrap items-center gap-4">
        <Avatar name={detail.client.name} src={detail.client.logoUrl} size={56} />
        <div className="min-w-0 flex-1">
          <h2 className={`truncate text-[28px] font-semibold leading-tight text-gray-900 ${heading}`}>{detail.client.name}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
            {profile?.status === "ativo" ? <Dot tone="good">Tráfego ativo</Dot> : profile?.status === "inativo" ? <Dot tone={RENEWAL_REASONS.has(profile.inactiveReason) ? "warn" : "muted"}>Inativo · {reason}</Dot> : <Dot tone="muted">Tráfego não informado</Dot>}
            {detail.pending.length > 0 && <Dot tone="warn">{detail.pending.length} pendente{detail.pending.length > 1 ? "s" : ""}</Dot>}
            {detail.scores[0] && <Dot tone="muted">NPS {detail.scores[0].npsScore.toFixed(1)}</Dot>}
          </div>
        </div>
        <Segmented label="Seções do acompanhamento" value={section} onChange={setSection} options={[{ value: "traffic", label: "Tráfego" }, { value: "relationship", label: "NPS e relacionamento" }]} />
      </div>}
      <ErrorNotice error={error} />
      {error && <button type="button" className={quietButton} onClick={() => void load()}>Tentar novamente</button>}
      {!detail && !error && <div role="status" aria-busy="true" className="space-y-4">
        <div className="flex items-center gap-4"><div className="h-14 w-14 animate-pulse rounded-[30%] bg-gray-200" /><div className="h-7 w-56 animate-pulse rounded-lg bg-gray-200" /></div>
        <div className="h-40 animate-pulse rounded-[18px] bg-gray-200/70" /><div className="grid gap-4 lg:grid-cols-2"><div className="h-56 animate-pulse rounded-[18px] bg-gray-200/70" /><div className="h-56 animate-pulse rounded-[18px] bg-gray-200/70" /></div>
        <span className="sr-only">Carregando acompanhamento…</span>
      </div>}
      {detail && section === "traffic" && <TrafficSection key={`traffic-${detail.client.id}`} detail={detail} editable={editable} users={users}
        onProfile={next => { update({ profile: next }); refreshPending(); }}
        onEntries={entries => { update({ entries }); refreshPending(); }}
        onOperation={operations => update({ operations })} />}
      {detail && section === "relationship" && <RelationshipSection key={`relationship-${detail.client.id}`} detail={detail} editable={editable}
        onScores={scores => update({ scores })} onOperation={operations => update({ operations })} />}
    </main>
  </div>;
}
