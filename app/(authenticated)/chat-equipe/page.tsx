"use client";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/contexts/auth-context";
import { Avatar } from "@/components/ui/avatar";
import { apiJson, fieldClass, buttonClass, primaryClass, ErrorNotice } from "@/components/workflows/controls";
interface Message { id: string; content: string; createdAt: string; author: { id: string; name: string; image?: string | null } }
export default function TeamChatPage() {
  const { user } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]), [online, setOnline] = useState<{ id: string; name: string }[]>([]), [content, setContent] = useState(""), [error, setError] = useState(""), [connected, setConnected] = useState(true), [loading, setLoading] = useState(true), [sending, setSending] = useState(false), [more, setMore] = useState(false), [olderBusy, setOlderBusy] = useState(false);
  const latest = useRef(""), request = useRef<{ id: string; content: string } | null>(null), viewport = useRef<HTMLDivElement>(null), pulseAt = useRef(0), polling = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => {
    let alive = true, timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (!alive) return;
      if (document.visibilityState !== "visible") { timer = setTimeout(poll, 5000); return; }
      try {
        const data = await apiJson(`/api/team-chat${latest.current ? `?after=${latest.current}` : ""}`);
        if (!alive) return;
        const element = viewport.current, nearEnd = !element || element.scrollHeight - element.scrollTop - element.clientHeight < 100;
        const first = !latest.current;
        setMessages(previous => { const ids = new Set(previous.map(m => m.id)); return [...previous, ...data.messages.filter((m: Message) => !ids.has(m.id))]; });
        if (data.messages.length) latest.current = data.messages[data.messages.length - 1].id;
        if (first) setMore(data.more);
        setOnline(data.online); setConnected(true);
        if (nearEnd && data.messages.length) requestAnimationFrame(() => { viewport.current?.scrollTo({ top: viewport.current.scrollHeight }); });
        if (Date.now() - pulseAt.current > 15000 || (nearEnd && data.messages.length)) {
          await apiJson("/api/team-chat", "POST", { action: "presence", ...(nearEnd ? { readAt: data.at } : {}) }); pulseAt.current = Date.now();
          window.dispatchEvent(new Event("hadar:chat-read"));
        }
      } catch { if (alive) setConnected(false); }
      finally { if (alive) { setLoading(false); timer = setTimeout(poll, 4000); } }
    }
    polling.current = async () => { clearTimeout(timer); await poll(); };
    void poll();
    return () => { alive = false; clearTimeout(timer); polling.current = null; };
  }, []);
  async function send(e: React.FormEvent) {
    e.preventDefault(); if (!content.trim() || sending) return;
    setSending(true); setError(""); const sentText = content.trim();
    if (!request.current || request.current.content !== sentText) request.current = { id: crypto.randomUUID(), content: sentText };
    try { await apiJson("/api/team-chat", "POST", { requestId: request.current.id, content: sentText }); setContent(previous => previous.trim() === sentText ? "" : previous); request.current = null; await polling.current?.(); }
    catch (e) { setError((e as Error).message); } finally { setSending(false); }
  }
  return <div className="mx-auto max-w-5xl"><header className="mb-5 flex flex-wrap justify-between gap-3"><div><h1 className="text-xl font-bold text-gray-900">Chat da equipe</h1><p className="mt-1 text-sm text-gray-500">Converse com a equipe e use @nome para mencionar alguém.</p></div><p role="status" className={`text-sm ${connected ? "text-emerald-700" : "text-amber-800"}`}>{connected ? `${online.length} online` : "Reconectando…"}</p></header><div className="rounded-xl border border-gray-200 bg-white"><div className="flex flex-wrap gap-2 border-b border-gray-100 px-4 py-3">{online.length ? online.map(member => <span key={member.id} className="flex items-center gap-1.5 text-xs text-gray-600"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{member.name}</span>) : <span className="text-xs text-gray-500">Sala interna da agência</span>}</div>
    <div ref={viewport} className="h-[min(42dvh,360px)] min-h-40 sm:h-[min(60vh,640px)] sm:min-h-64 space-y-5 overflow-y-auto p-4 sm:p-6" role="log" aria-label="Mensagens da equipe" aria-live="polite">
      {more && <button className={buttonClass} disabled={olderBusy} onClick={async () => { setOlderBusy(true); try { const data = await apiJson(`/api/team-chat?before=${messages[0].id}`); setMessages(previous => [...data.messages, ...previous]); setMore(data.more); } catch (e) { setError((e as Error).message); } finally { setOlderBusy(false); } }}>{olderBusy ? "Carregando…" : "Mensagens anteriores"}</button>}
      {loading ? <p role="status" className="text-sm text-gray-500">Carregando conversa…</p> : !messages.length && <p className="py-14 text-center text-sm text-gray-500">Nenhuma mensagem ainda. Comece a conversa.</p>}
      {messages.map(message => <article key={message.id} className={`flex items-start gap-3 ${message.author.id === user?.id ? "rounded-lg bg-gray-50 p-3" : ""}`}><Avatar name={message.author.name} image={message.author.image} size={32} /><div className="min-w-0 flex-1"><header className="flex flex-wrap items-baseline gap-2"><h2 className="text-sm font-semibold">{message.author.name}</h2><time className="text-xs text-gray-500" dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</time></header><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-700">{message.content}</p></div></article>)}
    </div><form onSubmit={send} className="border-t border-gray-200 p-4"><ErrorNotice error={error} /><label htmlFor="team-message" className="sr-only">Mensagem para a equipe</label><textarea id="team-message" className={fieldClass} rows={2} maxLength={4000} value={content} onChange={e => setContent(e.target.value)} placeholder="Escreva uma mensagem…" onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(e); } }} /><div className="mt-3 flex items-center justify-between gap-3"><p className="text-xs text-gray-500">Enter envia · Shift + Enter quebra a linha</p><button className={primaryClass} disabled={sending || !content.trim()}>{sending ? "Enviando…" : "Enviar"}</button></div></form></div></div>;
}
