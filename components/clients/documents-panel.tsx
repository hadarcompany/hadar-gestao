"use client";
import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/auth-context";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Download, ExternalLink } from "lucide-react";
import { documentDownload, documentFileName } from "@/lib/client-document-download";
import { apiJson, buttonClass, primaryClass, fieldClass, ErrorNotice, Field } from "@/components/workflows/controls";
export function DocumentsPanel({ clientId }: { clientId: string }) {
  const { user } = useAuth(), editable = user?.role === "ADMIN" || user?.permissions?.clientes === "edit";
  const [docs, setDocs] = useState<any[]>([]), [loading, setLoading] = useState(true), [name, setName] = useState(""), [url, setUrl] = useState(""), [file, setFile] = useState<File | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), [remove, setRemove] = useState<any>(null);
  const api = `/api/clients/${clientId}/documents`;
  async function load() { try { setDocs(await apiJson(api)); } catch (e) { setError((e as Error).message); } finally { setLoading(false); } }
  useEffect(() => { void load(); }, [clientId]);
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const formElement = e.currentTarget; setError(""); setBusy(true);
    try {
      const body = new FormData(); body.set("name", name || file?.name || ""); if (file) body.set("file", file); else body.set("url", url);
      const response = await fetch(api, { method: "POST", body }); const result = await response.json(); if (!response.ok) throw new Error(result.error);
      setDocs(previous => [result, ...previous]); setName(""); setUrl(""); setFile(null); formElement.reset();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <section className="space-y-5"><div><h3 className="font-semibold">Arquivos e documentos</h3><p className="mt-1 text-sm text-gray-500">Briefings, planos de ação e documentos deste cliente.</p></div><ErrorNotice error={error} />
    {loading ? <p role="status" className="text-sm text-gray-500">Carregando documentos…</p> : docs.length ? <ul className="divide-y divide-gray-100">{docs.map(doc => { const action = documentDownload(clientId, doc); return <li key={doc.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0"><a href={doc.url || `${api}?file=${doc.id}`} target="_blank" rel="noreferrer" className="break-words text-sm font-medium text-accent-dark underline underline-offset-2">{doc.name}</a><p className="mt-1 text-xs text-gray-500">{doc.createdBy.name} · {new Date(doc.createdAt).toLocaleDateString("pt-BR")}{doc.bytes ? ` · ${(doc.bytes / 1024).toFixed(0)} KB` : " · link"}</p></div><div className="flex shrink-0 flex-wrap gap-2">{action && <a href={action.href} download={action.download && !doc.url ? documentFileName(doc.name, doc.mime) : undefined} target={doc.url ? "_blank" : undefined} rel="noreferrer" className={`${buttonClass} inline-flex items-center gap-2`} aria-label={`${action.download ? "Baixar" : "Abrir original de"} ${doc.name}`}>{action.download ? <Download size={15}/> : <ExternalLink size={15}/>} {action.download ? "Baixar" : "Abrir original"}</a>}{editable && <button className={buttonClass} onClick={() => setRemove(doc)}>Excluir</button>}</div></li>;})}</ul> : <p className="rounded-lg bg-gray-50 p-5 text-sm text-gray-500">Nenhum documento adicionado.</p>}
    {editable && <form className="space-y-3 border-t border-gray-200 pt-4" onSubmit={save}><Field label="Nome do documento"><input className={fieldClass} maxLength={200} value={name} onChange={e => setName(e.target.value)} placeholder={file?.name || "Ex.: Plano de ação"} required={!file} /></Field><Field label="Link do documento"><input type="url" className={fieldClass} value={url} onChange={e => { setUrl(e.target.value); setFile(null); }} disabled={!!file} placeholder="https://…" required={!file} /></Field><Field label="Ou envie um arquivo (até 3 MB)"><input className="block w-full text-sm" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.docx,.xlsx" onChange={e => { setFile(e.target.files?.[0] || null); setUrl(""); }} /></Field><p className="text-xs text-gray-500">Para arquivos maiores, use um link do Drive.</p><button className={primaryClass} disabled={busy}>{busy ? "Salvando…" : "Adicionar documento"}</button></form>}
    <ConfirmDialog open={!!remove} onCancel={() => setRemove(null)} title="Excluir documento?" message={`O documento “${remove?.name || ""}” será removido deste cliente.`} onConfirm={async () => { try { await apiJson(api, "DELETE", { id: remove.id }); setDocs(previous => previous.filter(d => d.id !== remove.id)); setRemove(null); } catch (e) { setError((e as Error).message); } }} />
  </section>;
}
