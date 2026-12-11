"use client";

import { useEffect, useState } from "react";
import { CalendarDays, Clapperboard, Grid3X3, ImageOff, Layers, Search } from "lucide-react";
import { api, clock, dayKey, formats, states, type Post } from "./shared";
import { buttonClass, ErrorNotice } from "@/components/workflows/controls";

type FeedPost = Post & { previewUrl: string | null; previewMime: string | null };
type FeedPage = { posts: FeedPost[]; more: boolean };

export default function Feed({ clientId, clientName, month, setMonth, open, revision }: {
  clientId: string; clientName: string; month: string; setMonth: (month: string) => void;
  open: (post: Post) => void; revision: number;
}) {
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState<FeedPage[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  const ready = !!clientId && clientId !== "all";

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ clientId, month, page: String(page) });
    api(`/api/social/feed?${params}`, { signal: controller.signal })
      .then((result: FeedPage) => {
        if (!controller.signal.aborted) setPages(previous => [...previous.slice(0, page), result]);
      })
      .catch(error => {
        if (!controller.signal.aborted) setError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [clientId, month, page, ready, retry, revision]);

  if (!ready) return <div className="rounded-xl border border-gray-200 bg-white p-6"><h2 className="font-semibold">Prévia do feed</h2><p className="mt-1 text-sm text-gray-600">Selecione um cliente para ver os posts do Instagram.</p></div>;

  const term = search.trim().toLocaleLowerCase("pt-BR");
  const posts = pages.flatMap(result => result.posts).filter(post =>
    !term || `${post.caption} ${formats[post.format]} ${states[post.status]}`.toLocaleLowerCase("pt-BR").includes(term));
  const date = (post: FeedPost) => post.scheduledAt
    ? `${dayKey(post.scheduledAt).slice(8)}/${dayKey(post.scheduledAt).slice(5, 7)} · ${clock(post.scheduledAt)}` : "Sem agendamento";
  const title = (post: FeedPost) => post.caption.trim().split("\n")[0] || formats[post.format] || "Publicação";

  return <section aria-label="Prévia do feed do Instagram" className="rounded-xl border border-gray-200 bg-white" aria-busy={loading}>
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 p-5">
      <div><h2 className="flex items-center gap-2 text-lg font-semibold text-gray-900"><Grid3X3 size={18} />Feed de {clientName}</h2>
        <p className="mt-1 text-sm text-gray-600">Prévia dos conteúdos cadastrados no Navy App para o Instagram.</p></div>
      <label className="!flex-row items-center gap-2 text-sm text-gray-600"><CalendarDays size={16} /><span className="sr-only">Mês do feed</span>
        <input className="rounded-lg border border-gray-200 bg-white px-3 py-2" type="month" value={month} onChange={event => { if (event.target.value) setMonth(event.target.value); }} />
      </label>
    </header>
    <ErrorNotice error={error} />
    {error && <button className={`${buttonClass} m-4`} onClick={() => setRetry(value => value + 1)}>Tentar novamente</button>}
    <div className="grid min-w-0 lg:grid-cols-[minmax(235px,0.65fr)_minmax(0,1.5fr)]">
      <div className="min-w-0 border-b border-gray-200 lg:border-b-0 lg:border-r">
        <div className="flex items-center gap-2 border-b border-gray-200 px-4 py-3">
          <Search size={16} className="text-gray-500" />
          <input aria-label="Buscar posts do feed" placeholder="Buscar nos posts carregados…" type="search" value={search} onChange={event => setSearch(event.target.value)} className="min-w-0 flex-1 bg-transparent text-sm text-gray-900 outline-none focus-visible:ring-2 focus-visible:ring-accent/50" />
        </div>
        <ul className="max-h-48 divide-y divide-gray-100 overflow-y-auto lg:max-h-[34rem]">
          {posts.map(post => <li key={post.id}><button onClick={() => open(post)} className="!block w-full text-left !rounded-none !border-0 !px-4 !py-3 hover:!bg-gray-50 focus-visible:outline-accent">
            <span className="block truncate text-sm font-medium text-gray-900">{title(post)}</span>
            <span className="mt-1 block text-xs text-gray-600">{date(post)} · {states[post.status]}</span>
          </button></li>)}
        </ul>
        {pages.at(-1)?.more && <div className="border-t border-gray-200 p-4"><button className={buttonClass} disabled={loading} onClick={() => setPage(value => value + 1)}>Carregar mais posts</button></div>}
      </div>
      <div className="min-w-0 p-3 sm:p-5">
        {loading && !posts.length && <p role="status" className="p-4 text-sm text-gray-600">Carregando prévia…</p>}
        {!posts.length && !loading && !error && <p className="p-4 text-sm text-gray-600">{term ? "Nenhum post carregado corresponde à busca." : "Nenhum post de feed para este cliente no mês."}</p>}
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {posts.map(post => <button key={post.id} aria-label={`Abrir ${title(post)}, ${states[post.status]}`} onClick={() => open(post)} className="relative aspect-[3/4] min-w-0 overflow-hidden !rounded-lg !bg-gray-100 !p-0 text-left focus-visible:outline-accent">
            {post.previewUrl && post.previewMime?.startsWith("image/") ? <img loading="lazy" alt="" src={post.previewUrl} className="h-full w-full object-cover" /> :
              <span className="flex h-full flex-col items-center justify-center gap-1 px-1 text-center text-xs text-gray-600">
                {post.previewUrl ? <Clapperboard size={20} /> : <ImageOff size={20} />}
                {post.previewUrl ? "Ver vídeo" : "Mídia indisponível"}
              </span>}
            {post.format === "CAROUSEL" && <span className="absolute right-1.5 top-1.5 rounded bg-white p-1 text-gray-800"><Layers size={14} aria-label="Carrossel" /></span>}
            <span className="absolute inset-x-0 bottom-0 bg-gray-900/85 px-1.5 py-1 text-xs font-medium text-white line-clamp-2">{states[post.status]}</span>
          </button>)}
        </div>
      </div>
    </div>
  </section>;
}
