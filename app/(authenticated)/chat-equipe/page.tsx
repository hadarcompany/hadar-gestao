"use client";
import { BrandLoading } from "@/components/brand/loading-screen";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, LockKeyhole, Search, Users } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { Avatar } from "@/components/ui/avatar";
import { MentionText, MentionTextarea } from "@/components/tasks/mention-textarea";
import { apiJson, buttonClass, primaryClass, ErrorNotice } from "@/components/workflows/controls";
import { normalizeChatSearch, type ChatPerson } from "@/lib/team-chat";
interface Member extends ChatPerson { online: boolean; unread: number }
interface Message { id: string; content: string; createdAt: string; author: ChatPerson }
function Unread({ count }: { count: number }) { return count > 0 ? <span className="ml-auto rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-white" aria-label={`${count} não lidas`}>{count > 99 ? "99+" : count}</span> : null; }

function ChatScreen() {
  const { user } = useAuth(), router = useRouter(), searchParams = useSearchParams();
  const peerId = searchParams.get("peerId") || "";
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
  const onRead = useCallback(() => { window.dispatchEvent(new Event("hadar:chat-read")); if (Date.now() - refreshAt.current > 2000) { refreshAt.current = Date.now(); void refresh(); } }, [refresh]);
  function select(id: string) { setShowList(false); router.replace(id ? `/chat-equipe?peerId=${encodeURIComponent(id)}` : "/chat-equipe", { scroll: false }); }
  const selected = members.find(member => member.id === peerId);
  const people = members.filter(member => member.id !== user?.id && normalizeChatSearch(member.name).includes(normalizeChatSearch(search)));
  const setDraft = (value: string | ((previous: string) => string)) => setDrafts(previous => ({ ...previous, [peerId]: typeof value === "function" ? value(previous[peerId] || "") : value }));
  return <div className="mx-auto max-w-6xl"><header className="mb-4"><h1 className="text-xl font-bold text-gray-900">Chat da equipe</h1><p className="mt-1 text-sm text-gray-500">Converse com todos no grupo ou fale com uma pessoa no privado.</p></header>
    <div className="grid min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white md:grid-cols-[240px_minmax(0,1fr)]">
      <aside aria-label="Conversas" className={`${showList ? "block" : "hidden"} min-w-0 border-gray-200 md:block md:border-r`}>
        <div className="border-b border-gray-100 p-4"><button type="button" className={`${buttonClass} mb-3 md:hidden`} onClick={() => setShowList(false)}><ChevronLeft size={16} />Voltar à conversa</button><label className="relative block"><span className="sr-only">Buscar pessoa</span><Search size={16} className="pointer-events-none absolute left-3 top-3 text-gray-400" /><input type="search" className="w-full rounded-lg border border-gray-200 py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-accent/30" placeholder="Buscar pessoa…" value={search} onChange={e => setSearch(e.target.value)} /></label></div>
        <nav aria-label="Grupos e conversas privadas" className="max-h-[65dvh] overflow-y-auto p-2 md:max-h-[calc(100dvh-245px)]">
          <h2 className="px-3 pb-2 pt-2 text-xs font-semibold text-gray-500">Grupo da equipe</h2>
          <button type="button" aria-current={!peerId ? "page" : undefined} onClick={() => select("")} className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-sm ${!peerId ? "bg-accent/10 font-semibold text-accent-dark" : "text-gray-700 hover:bg-gray-50"}`}><Users size={19} className="shrink-0" /><span>Todos da equipe</span><Unread count={groupUnread} /></button>
          <h2 className="px-3 pb-2 pt-5 text-xs font-semibold text-gray-500">Conversas privadas</h2>
          {directoryLoading && <p role="status" className="px-3 py-3 text-sm text-gray-500">Carregando pessoas…</p>}
          {!directoryLoading && !people.length && <p className="px-3 py-3 text-sm text-gray-500">{search ? "Nenhuma pessoa encontrada." : "Ainda não há outras pessoas na equipe."}</p>}
          {people.map(member => <button type="button" key={member.id} aria-current={peerId === member.id ? "page" : undefined} onClick={() => select(member.id)} className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-sm ${peerId === member.id ? "bg-accent/10 text-accent-dark" : "text-gray-700 hover:bg-gray-50"}`}><Avatar name={member.name} image={member.image} size={30} /><span className="min-w-0 flex-1"><span className="block break-words font-medium">{member.name}</span><span className="mt-0.5 flex items-center gap-1.5 text-xs text-gray-500">{member.online && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />}{member.online ? "Online" : "Conversa privada"}</span></span><Unread count={member.unread} /></button>)}
          {directoryError && <div className="p-3"><p role="alert" className="text-xs text-red-700">{directoryError}</p><button type="button" className="mt-2 text-sm font-medium text-accent-dark underline" onClick={() => void refresh()}>Tentar novamente</button></div>}
        </nav>
      </aside>
      <section className={`${showList ? "hidden" : "flex"} min-w-0 flex-col md:flex`} aria-label={peerId ? `Conversa privada com ${selected?.name || "pessoa da equipe"}` : "Grupo da equipe"}>
        <header className="flex items-center gap-3 border-b border-gray-100 p-4"><button type="button" aria-label="Ver conversas" className={`${buttonClass} md:hidden`} onClick={() => setShowList(true)}><ChevronLeft size={16} />Conversas</button>{peerId ? <Avatar name={selected?.name || "Pessoa da equipe"} image={selected?.image} size={34} /> : <Users size={24} className="text-accent-dark" />}<div className="min-w-0"><h2 className="break-words text-sm font-semibold text-gray-900">{peerId ? selected?.name || "Conversa privada" : "Todos da equipe"}</h2><p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500">{peerId && <LockKeyhole size={12} />}{peerId ? "Somente vocês dois têm acesso a esta conversa." : "As mensagens deste grupo são visíveis para toda a equipe."}</p></div></header>
        <Conversation key={peerId} peerId={peerId} members={members} draft={drafts[peerId] || ""} setDraft={setDraft} onRead={onRead} visible={!showList} />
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
        if (nearEnd && data.messages.length) requestAnimationFrame(() => { viewport.current?.scrollTo({ top: viewport.current.scrollHeight }); });
        if (Date.now() - pulseAt.current > 15000 || (nearEnd && data.messages.length)) {
          await apiJson("/api/team-chat", "POST", { action: "presence", peerId, ...(nearEnd ? { readAt: data.at } : {}) });
          if (!alive) return;
          pulseAt.current = Date.now(); onRead();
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
      {messages.map(message => <article key={message.id} className={`flex items-start gap-3 ${message.author.id === user?.id ? "rounded-lg bg-gray-50 p-3" : ""}`}><Avatar name={message.author.name} image={message.author.image} size={30} /><div className="min-w-0 flex-1"><header className="flex flex-wrap items-baseline gap-2"><h3 className="text-sm font-semibold">{message.author.name}</h3><time className="text-xs text-gray-500" dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</time></header><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-700"><MentionText content={message.content} users={mentionMembers} /></p></div></article>)}
    </div>
    <form onSubmit={e => { e.preventDefault(); void send(); }} className="border-t border-gray-200 p-4"><ErrorNotice error={error} /><MentionTextarea key={peerId} value={draft} onChange={value => setDraft(value)} users={mentionMembers} onSubmit={() => void send()} submitOnEnter maxSuggestions={Number.MAX_SAFE_INTEGER} placement="above" maxLength={4000} ariaLabel={peerId ? "Mensagem privada" : "Mensagem para a equipe"} rows={2} placeholder="Escreva uma mensagem ou digite @ para mencionar…" /><div className="mt-3 flex items-center justify-between gap-3"><p className="text-xs text-gray-500">Enter envia · Shift + Enter quebra a linha</p><button className={primaryClass} disabled={sending || !draft.trim()}>{sending ? "Enviando…" : "Enviar"}</button></div></form>
  </>;
}
export default function TeamChatPage() { return <Suspense fallback={<p role="status" className="text-sm text-gray-500">Carregando chat…</p>}><ChatScreen /></Suspense>; }
