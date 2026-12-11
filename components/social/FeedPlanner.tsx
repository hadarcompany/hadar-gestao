"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Clapperboard, Grid3X3, ImagePlus, X } from "lucide-react";
import { buttonClass, ErrorNotice, fieldClass, Field } from "@/components/workflows/controls";
import s from "@/app/(authenticated)/publicacoes/social.module.css";
import { FEED_IMAGE_MAX_BYTES, FEED_IMAGE_TYPES, feedFormats, type FeedFormat, type PlannedPost } from "@/lib/social/feed-planning";
import { api, dayKey } from "./shared";

const route = "/api/social/feed-planning";
const accepted = FEED_IMAGE_TYPES.join(",");
const itemDate = (date: string | null) => date ? date.split("-").reverse().join("/") : "Sem data";
type Page = { posts: PlannedPost[]; more: boolean };

async function prepareImage(file: File) {
  if (!file.size || file.size > 25 * FEED_IMAGE_MAX_BYTES)
    throw Error("Selecione uma imagem de até 25 MB.");
  const bitmap = await createImageBitmap(file).catch(() => { throw Error("Não foi possível abrir a imagem. Use JPG, PNG ou WebP."); });
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= FEED_IMAGE_MAX_BYTES && FEED_IMAGE_TYPES.includes(file.type)) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw Error("Não foi possível preparar a imagem.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.88, 0.72, 0.55]) {
      const compressed = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", quality));
      if (compressed?.type === "image/webp" && compressed.size <= FEED_IMAGE_MAX_BYTES)
        return new File([compressed], "previa.webp", { type: compressed.type });
    }
    throw Error("A imagem é grande demais para a prévia. Envie uma versão menor.");
  } finally {
    bitmap.close();
  }
}

export default function FeedPlanner({ clientId, clientName, editable, month, setMonth, revision }: {
  clientId: string; clientName: string; editable: boolean; month: string;
  setMonth: (value: string) => void; revision: number;
}) {
  const ready = !!clientId && clientId !== "all";
  const [pages, setPages] = useState<Page[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(ready);
  const [editor, setEditor] = useState<{ item?: PlannedPost } | null>(null);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const timer = setTimeout(() => {
      const query = new URLSearchParams({ clientId, month, page: String(page), search });
      api(`${route}?${query}`, { signal: controller.signal })
        .then((result: Page) => setPages(previous => [...previous.slice(0, page), result]))
        .catch(error => { if (!controller.signal.aborted) setError(error.message); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, search ? 180 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [ready, clientId, month, page, search, reload, revision]);

  function refresh(message: string, plannedOn?: string | null) {
    setNotice(message);
    setEditor(null);
    setPage(0);
    setPages([]);
    setReload(value => value + 1);
    if (plannedOn && plannedOn.slice(0, 7) !== month) setMonth(plannedOn.slice(0, 7));
  }

  if (!ready) return <section className="rounded-xl border border-gray-200 bg-white p-5">
    <h2 className="text-lg font-semibold text-gray-900">Planejamento do feed</h2>
    <p className="mt-1 text-sm text-gray-600">Selecione um cliente para montar a grade do Instagram.</p>
  </section>;

  const posts = pages.flatMap(result => result.posts);
  const imageUrl = (post: PlannedPost) => `${route}?${new URLSearchParams({ clientId, id: post.id, v: post.updatedAt })}`;
  return <section className="rounded-xl border border-gray-200 bg-white" aria-labelledby="feed-planner-title">
    <header className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-200 p-4 sm:p-5">
      <div className="min-w-0">
        <h2 id="feed-planner-title" className="flex items-center gap-2 break-words text-lg font-semibold text-gray-900"><Grid3X3 size={18} className="shrink-0" />Feed de {clientName}</h2>
        <p className="mt-1 text-sm text-gray-600">Organize artes e capas antes de publicar.</p>
      </div>
      {editable && <button type="button" className={s.primary} onClick={() => setEditor({})}><ImagePlus size={16} /> Adicionar à prévia</button>}
    </header>
    <div className="p-3 sm:p-5">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 sm:max-w-xs">
          <Field label="Buscar na prévia"><input type="search" className={fieldClass} value={search} onChange={event => {
            setPages([]); setPage(0); setSearch(event.target.value);
          }} placeholder="Título da arte ou capa" /></Field>
        </div>
        <div className="w-full sm:w-44">
          <Field label="Mês da prévia"><input type="month" className={fieldClass} value={month} onChange={event => {
            if (event.target.value) { setPages([]); setPage(0); setMonth(event.target.value); }
          }} /></Field>
        </div>
      </div>
      {notice && <p role="status" className="mb-3 text-sm text-gray-700">{notice}</p>}
      <ErrorNotice error={error} />
      {error && <button type="button" className={buttonClass} onClick={() => setReload(value => value + 1)}>Tentar novamente</button>}
      {!posts.length && !error && <p role={loading ? "status" : undefined} className="rounded-lg border border-dashed border-gray-300 p-5 text-sm text-gray-600">
        {loading ? "Carregando prévia…" : search ? "Nenhum conteúdo corresponde à busca." : "A grade está vazia para este mês. As artes sem data também aparecem aqui."}
      </p>}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-3" aria-busy={loading}>
        {posts.map(post => <button key={post.id} type="button" onClick={() => { setNotice(""); setEditor({ item: post }); }}
          aria-label={`${post.title} · ${feedFormats[post.format]} · ${itemDate(post.plannedOn)}`}
          className="relative block aspect-[3/4] min-w-0 overflow-hidden !rounded-lg !bg-gray-100 !p-0 text-left focus-visible:outline-accent">
          <img src={imageUrl(post)} alt="" loading="lazy" className="h-full w-full object-cover" />
          {post.format === "REEL" && <span className="absolute right-1 top-1 rounded bg-black/75 p-1 text-white"><Clapperboard size={15} /></span>}
          <span className="absolute inset-x-0 bottom-0 block truncate bg-black/75 px-1.5 py-1 text-xs font-medium text-white sm:px-2">{post.title}</span>
        </button>)}
      </div>
      {pages.at(-1)?.more && <button type="button" className={`${buttonClass} mt-4`} disabled={loading} onClick={() => setPage(value => value + 1)}>Carregar mais</button>}
    </div>
    {editor && <PreviewEditor clientId={clientId} item={editor.item} src={editor.item && imageUrl(editor.item)} month={month} editable={editable}
      close={() => setEditor(null)} refresh={refresh} />}
  </section>;
}

function PreviewEditor({ clientId, item, src, month, editable, close, refresh }: {
  clientId: string; item?: PlannedPost; src?: string; month: string; editable: boolean;
  close: () => void; refresh: (message: string, date?: string | null) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [format, setFormat] = useState<FeedFormat>(item?.format || "POST");
  const [file, setFile] = useState<File | null>(null);
  const [localImage, setLocalImage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLInputElement>("input[name=title]")?.focus();
  }, []);
  useEffect(() => {
    if (!file) { setLocalImage(""); return; }
    const url = URL.createObjectURL(file);
    setLocalImage(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      body.set("clientId", clientId);
      if (file) body.set("file", await prepareImage(file));
      const saved: PlannedPost = await api(item ? `${route}?id=${encodeURIComponent(item.id)}` : route, {
        method: item ? "PATCH" : "POST", body,
      });
      refresh(item ? "Prévia atualizada." : "Conteúdo adicionado à prévia.", saved.plannedOn);
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!item) return;
    setBusy(true);
    setError("");
    try {
      await api(`${route}?${new URLSearchParams({ clientId, id: item.id })}`, { method: "DELETE" });
      refresh("Conteúdo removido da prévia.");
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  return <dialog ref={dialog} onCancel={event => { event.preventDefault(); if (!busy) close(); }}
    className="m-auto max-h-[90dvh] w-[min(32rem,calc(100%-1.5rem))] overflow-y-auto rounded-2xl border border-gray-200 bg-white p-0 text-gray-900 shadow-xl backdrop:bg-black/45"
    aria-labelledby="planned-post-title">
    <div className="flex items-center justify-between gap-4 border-b border-gray-200 p-4">
      <h2 id="planned-post-title" className="text-base font-semibold">{!item ? "Adicionar à prévia" : editable ? "Editar prévia" : item.title}</h2>
      <button type="button" aria-label="Fechar prévia" disabled={busy} className={buttonClass} onClick={close}><X size={16} /></button>
    </div>
    <div className="space-y-4 p-4">
      {(localImage || src) && <img src={localImage || src} alt={item?.title || "Imagem selecionada"} className="mx-auto max-h-52 max-w-full rounded-md object-contain" />}
      <ErrorNotice error={error} />
      {!editable && item && <p className="text-sm text-gray-600">{feedFormats[item.format]} · {itemDate(item.plannedOn)}</p>}
      {editable && <form className="space-y-4" onSubmit={save}>
        <Field label="Título"><input autoFocus required maxLength={120} name="title" defaultValue={item?.title} className={fieldClass} disabled={busy} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Formato"><select name="format" value={format} onChange={event => setFormat(event.target.value as FeedFormat)} className={fieldClass} disabled={busy}>
            {Object.entries(feedFormats).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></Field>
          <Field label="Data planejada (opcional)"><input type="date" name="plannedOn" defaultValue={item?.plannedOn ?? (!item && month !== dayKey(new Date()).slice(0, 7) ? `${month}-01` : "")} className={fieldClass} disabled={busy} /></Field>
        </div>
        <Field label={format === "REEL" ? "Imagem da capa" : "Imagem do post"}>
          <input type="file" accept={accepted} required={!item} disabled={busy} className={fieldClass} onChange={event => setFile(event.target.files?.[0] || null)} />
        </Field>
        <p className="text-xs text-gray-600">JPG, PNG ou WebP. A imagem é salva apenas no planejamento.</p>
        {removing ? <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 pt-3"><p className="w-full text-sm">Remover este conteúdo da prévia?</p>
          <button type="button" className={buttonClass} disabled={busy} onClick={() => setRemoving(false)}>Voltar</button>
          <button type="button" className={`${buttonClass} !text-red-700`} disabled={busy} onClick={() => void remove()}>Confirmar remoção</button>
        </div> : <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 pt-3">
          {item && <button type="button" disabled={busy} onClick={() => setRemoving(true)} className={`${buttonClass} !text-red-700`}>Remover</button>}
          <button type="submit" disabled={busy} className={`${s.primary} ml-auto`}>{busy ? "Salvando…" : "Salvar na prévia"}</button>
        </div>}
      </form>}
    </div>
  </dialog>;
}
