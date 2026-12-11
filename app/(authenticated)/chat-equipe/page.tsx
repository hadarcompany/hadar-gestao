"use client";
import { BrandLoading } from "@/components/brand/loading-screen";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Activity, ChevronLeft, Hash, LockKeyhole, Search } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { Avatar } from "@/components/ui/avatar";
import { MentionText, MentionTextarea } from "@/components/tasks/mention-textarea";
import { apiJson, buttonClass, primaryClass, ErrorNotice } from "@/components/workflows/controls";
import { normalizeChatSearch, type ChatPerson } from "@/lib/team-chat";
import { TeamActivityPanel } from "@/components/chat/team-activity";
import { ClientChatPanel } from "@/components/clients/client-chat-panel";
import { canView, isAdmin } from "@/lib/permissions";
import { lookupJson } from "@/lib/lookup-client";
interface Member extends ChatPerson { online: boolean; unread: number }
interface Message { id: string; content: string; createdAt: string; author: ChatPerson }
function Unread({ count }: { count: number }) { return count > 0 ? <span className="ml-auto rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-white" aria-label={`${count} não lidas`}>{count > 99 ? "99+" : count}</span> : null; }

function ChatScreen() {
  const { user } = useAuth(), router = useRouter(), searchParams = useSearchParams();
  const peerId = searchParams.get("peerId") || "";
  const clientId = searchParams.get("clientId") || "";
  const activity = searchParams.get("activity") === "1" && !!user && isAdmin(user);
  const viewClients = !!user && canView(user, "clientes");
  const [clients, setClients] = useState<Array<{ id: string; name: string }>>([]);
  const [clientError, setClientError] = useState("");
  const [members, setMembers] = useState<Member[]>([]), [groupUnread, setGroupUnread] = useState(0), [directoryError, setDirectoryError] = useState(""), [directoryLoading, setDirectoryLoading] = useState(true), [search, setSearch] = useState(""), [showList, setShowList] = useState(false), [drafts, setDrafts] = useState<Record<string, string>>({});
  const alive = useRef(true), directoryBusy = useRef(false), refreshAt = useRef(0);
  const refresh = useCallback(async () => {
    if (directoryBusy.current || !user) return;
    directoryBusy.current = true;
    try { const data = await apiJson("/api/team-chat?directory=1"); if (alive.current) { setMembers(data.users); setGroupUnread(data.groupUnread); setDirectoryError(""); } }
    catch { if (alive.current) setDirectoryError("Não foi possível atualizar a equipe. Tente novamente."); }
    finally { directoryBusy.current = false; if (alive.current) setDirectoryLoading(false); }
  }, [user]);
  useEffect(() => { alive.current = true; void refresh(); const timer = setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 20000); return () => { alive.current = false; clearInterval(timer); }; }, [refresh]);
  useEffect(() => {
    if (!viewClients) return;
    let active = true;
    lookupJson("/api/clients?view=lookup").then((rows: { id: string; name: string }[]) => {
      if (active) setClients(Array.isArray(rows) ? rows : []);
    }).catch(() => { if (active) setClientError("Não foi possível carregar os canais dos clientes."); });
    return () => { active = false; };
  }, [viewClients]);
  const onRead = useCallback(() => { window.dispatchEvent(new Event("hadar:chat-read")); if (Date.now() - refreshAt.current > 2000) { refreshAt.current = Date.now(); void refresh(); } }, [refresh]);
  function select(param?: "peerId" | "clientId" | "activity", value?: string) {
    setShowList(false);
    router.replace(param && value ? `/chat-equipe?${new URLSearchParams({ [param]: value })}` : "/chat-equipe", { scroll: false });
  }
  const selected = members.find(member => member.id === peerId);
  const people = members.filter(member => member.id !== user?.id && normalizeChatSearch(member.name).includes(normalizeChatSearch(search)));
  const visibleClients = clients.filter(client => normalizeChatSearch(client.name).includes(normalizeChatSearch(search)));
  const selectedClient = viewClients ? clients.find(client => client.id === clientId) : undefined;
  const title = activity ? "Atividade da equipe" : selectedClient?.name || (peerId ? selected?.name || "Conversa privada" : "Todos da equipe");
  const setDraft = (value: string | ((previous: string) => string)) => setDrafts(previous => ({ ...previous, [peerId]: typeof value === "function" ? value(previous[peerId] || "") : value }));
  return <div className="mx-auto max-w-[1420px]"><header className="mb-4"><h1 className="text-xl font-bold text-gray-900">Chat da equipe</h1><p className="mt-1 text-sm text-gray-600">Canais da agência, canais dos clientes e mensagens privadas.</p></header>
    <div className="grid min-w-0 overflow-hidden rounded-2xl border border-gray-200 bg-white md:grid-cols-[236px_minmax(0,1fr)]">
      <aside aria-label="Conversas" className={`${showList ? "block" : "hidden"} min-w-0 border-gray-200 bg-gray-50/60 md:block md:border-r`}>
        <div className="border-b border-gray-100 p-4"><button type="button" className={`${buttonClass} mb-3 md:hidden`} onClick={() => setShowList(false)}><ChevronLeft size={16} />Voltar à conversa</button><label className="relative block"><span className="sr-only">Buscar canais ou pessoas</span><Search size={16} className="pointer-events-none absolute left-3 top-3 text-gray-500" /><input type="search" className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-accent/30" placeholder="Buscar conversas…" value={search} onChange={e => setSearch(e.target.value)} /></label></div>
        <nav aria-label="Canais e conversas privadas" className="max-h-[65dvh] space-y-1 overflow-y-auto p-2 md:max-h-[calc(100dvh-245px)]">
          <h2 className="px-3 pb-2 pt-2 text-xs font-semibold text-gray-600">Canais da agência</h2>
          <button type="button" aria-current={!peerId && !clientId && !activity ? "page" : undefined} onClick={() => select()} className={`team-channel ${!peerId && !clientId && !activity ? "team-channel-active" : ""}`}><Hash size={17} className="shrink-0" /><span>Todos da equipe</span><Unread count={groupUnread} /></button>
          {!!user && isAdmin(user) && <button type="button" aria-current={activity ? "page" : undefined} onClick={() => select("activity", "1")} className={`team-channel ${activity ? "team-channel-active" : ""}`}><Activity size={17} />Atividade da equipe</button>}
          {viewClients && <details open={!!clientId || !!search || undefined} className="group px-1 pt-3">
            <summary className="cursor-pointer rounded px-2 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100">Canais dos clientes</summary>
            {clientError && <p role="alert" className="px-2 py-2 text-xs text-red-700">{clientError}</p>}
            {visibleClients.map(client => <button type="button" key={client.id} aria-current={clientId === client.id ? "page" : undefined} onClick={() => select("clientId", client.id)} className={`team-channel ${clientId === client.id ? "team-channel-active" : ""}`}><Hash size={15} className="shrink-0" /><span className="min-w-0 truncate">{client.name}</span></button>)}
          </details>}
          <h2 className="px-3 pb-2 pt-5 text-xs font-semibold text-gray-500">Conversas privadas</h2>
          {directoryLoading && <p role="status" className="px-3 py-3 text-sm text-gray-500">Carregando pessoas…</p>}
          {!directoryLoading && !people.length && <p className="px-3 py-3 text-sm text-gray-500">{search ? "Nenhuma pessoa encontrada." : "Ainda não há outras pessoas na equipe."}</p>}
          {people.map(member => <button type="button" key={member.id} aria-current={peerId === member.id ? "page" : undefined} onClick={() => select("peerId", member.id)} className={`team-channel ${peerId === member.id ? "team-channel-active" : ""}`}><Avatar name={member.name} image={member.image} size={27} /><span className="min-w-0 flex-1"><span className="block break-words font-medium">{member.name}</span>{member.online && <span className="text-xs text-gray-600">Online</span>}</span><Unread count={member.unread} /></button>)}
          {directoryError && <div className="p-3"><p role="alert" className="text-xs text-red-700">{directoryError}</p><button type="button" className="mt-2 text-sm font-medium text-accent-dark underline" onClick={() => void refresh()}>Tentar novamente</button></div>}
        </nav>
      </aside>
      <section className={`${showList ? "hidden" : "flex"} min-w-0 flex-col md:flex`} aria-label={title}>
        <header className="flex items-center gap-3 border-b border-gray-100 p-4"><button type="button" aria-label="Ver conversas" className={`${buttonClass} md:hidden`} onClick={() => setShowList(true)}><ChevronLeft size={16} />Conversas</button>{peerId ? <Avatar name={selected?.name || "Pessoa da equipe"} image={selected?.image} size={34} /> : activity ? <Activity size={21} /> : <Hash size={21} />}<div className="min-w-0"><h2 className="break-words text-sm font-semibold text-gray-900">{title}</h2><p className="mt-0.5 flex items-center gap-1 text-xs text-gray-600">{peerId && <LockKeyhole size={12} />}{activity ? "Visível apenas para administradores." : selectedClient ? "Conversa interna sobre este cliente." : peerId ? "Somente vocês dois têm acesso." : "Conversa visível para toda a equipe."}</p></div></header>
        {activity ? <TeamActivityPanel members={members} /> : selectedClient ? <div className="min-w-0 p-4"><ClientChatPanel key={selectedClient.id} clientId={selectedClient.id} /></div> : clientId ? <p className="p-4 text-sm text-gray-600">{clientError || "Selecione um canal disponível na lista."}</p> : <Conversation key={peerId} peerId={peerId} members={members} draft={drafts[peerId] || ""} setDraft={setDraft} onRead={onRead} visible={!showList} />}
      </section>
    </div>
  </div>;
}

function Conversation({ peerId, members, draft, setDraft, onRead, visible }: { peerId: string; members: Member[]; draft: string; setDraft: (value: string | ((previous: string) => string)) => void; onRead: () => void; visible: boolean }) {
  const { user } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]), [error, setError] = useState(""), [connected, setConnected] = useState(true), [loading, setLoading] = useState(true), [sending, setSending] = useState(false), [more, setMore] = useState(false), [olderBusy, setOlderBusy] = useState(false);
  const latest = useRef(""), request = useRef<{ id: string; content: string } | null>(null), viewport = useRef<HTMLDivElement>(null), pulseAt = useRef(0), polling = useRef<(() => Promise<void>) | null>(null), mounted = useRef(true);
  const channel = peerId ? `peerId=${encodeURIComponent(peerId)}&` : "";
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    let alive = true, busy = false, timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (!alive || busy) return;
      if (!visible || document.visibilityState !== "visible") { timer = setTimeout(poll, 4000); return; }
      busy = true;
      try {
        const data = await apiJson(`/api/team-chat?${channel}${latest.current ? `after=${encodeURIComponent(latest.current)}` : ""}`);
        if (!alive) return;
        const element = viewport.current, nearEnd = !element || element.scrollHeight - element.scrollTop - element.clientHeight < 100, first = !latest.current;
        setMessages(previous => { const ids = new Set(previous.map(m => m.id)); return [...previous, ...data.messages.filter((m: Message) => !ids.has(m.id))]; });
        if (data.messages.length) latest.current = data.messages[data.messages.length - 1].id;
        if (first) setMore(data.more);
        setConnected(true);
        setLoading(false);
        if (nearEnd && data.messages.length) requestAnimationFrame(() => { viewport.current?.scrollTo({ top: viewport.current.scrollHeight }); });
        if (Date.now() - pulseAt.current > 15000 || (nearEnd && data.messages.length)) {
          try {
            await apiJson("/api/team-chat", "POST", { action: "presence", peerId, ...(nearEnd ? { readAt: data.at } : {}) });
            if (!alive) return;
            pulseAt.current = Date.now(); onRead();
          } catch {
            // Refreshing presence can be retried on the next successful fetch.
          }
        }
      } catch { if (alive) setConnected(false); }
      finally { busy = false; if (alive) { setLoading(false); timer = setTimeout(poll, 4000); } }
    }
    polling.current = async () => { clearTimeout(timer); await poll(); };
    void poll(); return () => { alive = false; clearTimeout(timer); polling.current = null; };
  }, [channel, peerId, visible, onRead]);
  async function send() {
    if (!draft.trim() || sending) return;
    setSending(true); setError(""); const sentText = draft.trim();
    if (!request.current || request.current.content !== sentText) request.current = { id: crypto.randomUUID(), content: sentText };
    try {
      const result = await apiJson("/api/team-chat", "POST", { peerId, requestId: request.current.id, content: sentText });
      setDraft(previous => previous.trim() === sentText ? "" : previous); request.current = null;
      if (mounted.current && user) { setMessages(previous => previous.some(m => m.id === result.id) ? previous : [...previous, { id: result.id, content: sentText, createdAt: result.createdAt, author: { id: user.id, name: user.name, image: user.image } }]); requestAnimationFrame(() => viewport.current?.scrollTo({ top: viewport.current.scrollHeight })); }
      await polling.current?.();
    } catch (e) { if (mounted.current) setError((e as Error).message); }
    finally { if (mounted.current) setSending(false); }
  }
  const mentionMembers = peerId ? members.filter(member => [user?.id, peerId].includes(member.id)) : members;
  return <><div className="flex items-center justify-between gap-2 px-4 pt-2"><p role="status" className={`text-xs ${connected ? "text-gray-500" : "text-amber-800"}`}>{connected ? "Mensagens atualizadas automaticamente" : "Não foi possível atualizar. Reconectando…"}</p></div>
    <div ref={viewport} className="h-[min(44dvh,400px)] min-h-40 space-y-5 overflow-y-auto p-4 sm:h-[min(53dvh,600px)] sm:min-h-64 sm:p-5" role="log" aria-label={peerId ? "Mensagens privadas" : "Mensagens da equipe"} aria-live="polite">
      {more && <button type="button" className={buttonClass} disabled={olderBusy} onClick={async () => { setOlderBusy(true); const oldHeight = viewport.current?.scrollHeight || 0, oldTop = viewport.current?.scrollTop || 0; try { const data = await apiJson(`/api/team-chat?${channel}before=${encodeURIComponent(messages[0].id)}`); if (!mounted.current) return; setMessages(previous => [...data.messages, ...previous.filter(item => !data.messages.some((older: Message) => older.id === item.id))]); setMore(data.more); requestAnimationFrame(() => { if (viewport.current) viewport.current.scrollTop = oldTop + viewport.current.scrollHeight - oldHeight; }); } catch (e) { if (mounted.current) setError((e as Error).message); } finally { if (mounted.current) setOlderBusy(false); } }}>{olderBusy ? "Carregando…" : "Mensagens anteriores"}</button>}
      {loading ? <BrandLoading label="Carregando conversa…"><p role="status" className="text-sm text-gray-500">Carregando conversa…</p></BrandLoading> : !messages.length && <p className="py-12 text-center text-sm text-gray-500">{peerId ? "Esta conversa é privada. Envie a primeira mensagem." : "Nenhuma mensagem ainda. Comece a conversa."}</p>}
      {messages.map(message => <article key={message.id} className="flex items-start gap-3"><Avatar name={message.author.name} image={message.author.image} size={32} /><div className="min-w-0 flex-1"><header className="flex flex-wrap items-baseline gap-2"><h3 className="text-sm font-semibold">{message.author.name}</h3><time className="text-xs text-gray-600" dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</time></header><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-700"><MentionText content={message.content} users={mentionMembers} /></p></div></article>)}
    </div>
    <form onSubmit={e => { e.preventDefault(); void send(); }} className="border-t border-gray-200 p-4"><ErrorNotice error={error} /><MentionTextarea key={peerId} value={draft} onChange={value => setDraft(value)} users={mentionMembers} onSubmit={() => void send()} submitOnEnter maxSuggestions={Number.MAX_SAFE_INTEGER} placement="above" maxLength={4000} ariaLabel={peerId ? "Mensagem privada" : "Mensagem para a equipe"} rows={2} placeholder="Escreva uma mensagem ou digite @ para mencionar…" /><div className="mt-3 flex items-center justify-between gap-3"><p className="text-xs text-gray-500">Enter envia · Shift + Enter quebra a linha</p><button className={primaryClass} disabled={sending || !draft.trim()}>{sending ? "Enviando…" : "Enviar"}</button></div></form>
  </>;
}
export default function TeamChatPage() { return <Suspense fallback={<p role="status" className="text-sm text-gray-500">Carregando chat…</p>}><ChatScreen /></Suspense>; }
