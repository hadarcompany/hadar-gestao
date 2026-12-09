"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Files } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { InlineCell, InlineField } from "@/components/ui/inline-cell";
import { canEdit } from "@/lib/permissions";
import { lookupJson } from "@/lib/lookup-client";
import { Modal } from "@/components/ui/modal";
import { DocumentsPanel } from "@/components/clients/documents-panel";
import { apiJson, fieldClass, buttonClass, primaryClass, ErrorNotice, Field } from "@/components/workflows/controls";
import { AD_CHANNELS, REVIEW_STATUSES, operationFields, operationReviewState, safeOperationLink, selectedChannels, type OperationFields } from "@/lib/client-operations";
import { ReviewStatusPicker } from "@/components/clients/review-status-picker";
import { InlineDateCalendar } from "@/components/ui/inline-date-calendar";
import { formatDateBR } from "@/lib/dates";
import styles from "./operations-table.module.css";

interface Operation {
  fields: OperationFields;
  checkedCycle: string | null;
  checkedAt: string | null;
  checkedBy: string | null;
  version: number;
  updatedAt: string;
  relationshipTaskId: string | null;
}
interface Row {
  id: string;
  name: string;
  serviceBilling: string;
  services: { id: string; name: string | null; type: string; status: string }[];
  _count?: { documents: number };
  operations: Operation | null;
}
interface ReviewHistory { id: string; cycle: string; checkedAt: string; checkedBy: string; snapshot: OperationFields }

const labels: Record<string, string> = { cartao: "Cartão", pix: "PIX", boleto: "Boleto", regular: "Em dia", pendente: "Pendente", vencido: "Vencido", otimo: "Ótimo", bom: "Bom", ruim: "Ruim" };
const choices = (values: string[]) => [{ value: "", label: "Não informado" }, ...values.map(value => ({ value, label: labels[value] }))];
const headings = ["Clientes", "Status", "Data de conferência", "Observação", "Canais", "Data de vencimento", "Créditos", "Situação Ads", "Situação Serv.", "ADS", "Temperatura dos Anúncios", "Temperatura do Cliente", "Último update", "Serviços Contratados", "MAPA MENTAL", "Arquivos", "Google Meu Negócio", "Histórico"];
const cellClass = "border-r border-gray-100 px-3 py-3 align-middle";
const dateBR = (date: string) => new Date(date).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

function ChannelChoices({ value, onChange, disabled }: { value: string[]; onChange: (value: string[]) => void; disabled?: boolean }) {
  const options = [...AD_CHANNELS, ...value.filter(channel => !AD_CHANNELS.includes(channel))];
  return <fieldset disabled={disabled} className="space-y-2">
    <legend className="mb-2 text-sm text-gray-600">Selecione um ou mais canais.</legend>
    {options.map(channel => <label key={channel} className="flex min-h-9 items-center gap-2 text-sm text-gray-900">
      <input type="checkbox" className="h-4 w-4 accent-accent" checked={value.includes(channel)} onChange={e => onChange(e.target.checked ? [...value, channel] : value.filter(item => item !== channel))} />{channel}
    </label>)}
  </fieldset>;
}

function Channels({ value }: { value: string }) {
  const selected = selectedChannels(value);
  return selected.length ? <span className="flex flex-wrap gap-1">{selected.map(channel => <span key={channel} className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-xs font-medium text-blue-900">{channel}</span>)}</span> : <>—</>;
}

export function OperationsTable({ onOpenClient }: { onOpenClient: (id: string) => void }) {
  const { user } = useAuth();
  const [rows, setRows] = useState<Row[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [search, setSearch] = useState(""), [busy, setBusy] = useState("");
  const [owner, setOwner] = useState(""), [users, setUsers] = useState<{ id: string; name: string }[]>([]);
  const [history, setHistory] = useState<ReviewHistory[] | null>(null), [documents, setDocuments] = useState<Row | null>(null), [notice, setNotice] = useState("");
  const revision = useRef(0), pending = useRef(false), mounted = useRef(false);
  const tableRegion = useRef<HTMLDivElement>(null), selectAll = useRef<HTMLInputElement>(null);
  const bottomScroll = useRef<HTMLDivElement>(null), table = useRef<HTMLTableElement>(null);
  const [scrollWidth, setScrollWidth] = useState(3040);
  const [selected, setSelected] = useState<Set<string>>(new Set()), [bulkStatus, setBulkStatus] = useState("");
  const [bulkConfirm, setBulkConfirm] = useState<{ clients: { id: string; version: number }[]; reviewStatus: string } | null>(null);
  const editable = !!user && canEdit(user, "clientes");

  async function load() {
    if (pending.current) return;
    const generation = ++revision.current;
    try {
      const data = await apiJson("/api/clients/operations");
      if (!mounted.current || generation !== revision.current) return;
      setRows(data.clients); setOwner(data.ownerId || ""); setError("");
    } catch (e) { if (mounted.current && generation === revision.current) setError((e as Error).message); }
    finally { if (mounted.current && generation === revision.current) setLoading(false); }
  }
  useEffect(() => {
    mounted.current = true;
    void load(); lookupJson("/api/users").then(data => { if (mounted.current) setUsers(data); }).catch(() => {});
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 60000);
    return () => { mounted.current = false; ++revision.current; clearInterval(timer); };
  }, []);
  useEffect(() => { if (selectAll.current) selectAll.current.indeterminate = selected.size > 0 && selected.size < visible.length; });
  useEffect(() => {
    if (!table.current || !tableRegion.current || !bottomScroll.current) return;
    const resize = new ResizeObserver(() => setScrollWidth((table.current?.scrollWidth || 3040) - (tableRegion.current?.clientWidth || 0) + (bottomScroll.current?.clientWidth || 0)));
    resize.observe(table.current); resize.observe(tableRegion.current); resize.observe(bottomScroll.current);
    return () => resize.disconnect();
  }, [loading]);
  function syncScroll(source: "table" | "bottom") {
    const from = source === "table" ? tableRegion.current : bottomScroll.current;
    const to = source === "table" ? bottomScroll.current : tableRegion.current;
    if (from && to && Math.abs(to.scrollLeft - from.scrollLeft) > 1) to.scrollLeft = from.scrollLeft;
  }

  async function saveBulk() {
    if (!bulkConfirm || pending.current) return;
    pending.current = true; ++revision.current; setBusy("bulk"); setError(""); setNotice("");
    try {
      const result = await apiJson("/api/clients/operations", "PATCH", { action: "review-status", ...bulkConfirm });
      const updated = new Map<string, Operation>(result.operations.map((operation: Operation & { clientId: string }) => [operation.clientId, operation]));
      if (!mounted.current) return;
      setRows(previous => previous.map(row => updated.has(row.id) ? { ...row, operations: updated.get(row.id)! } : row));
      setNotice(bulkConfirm.reviewStatus ? `Status aplicado a ${result.updated} cliente(s).` : `Conferência reiniciada para ${result.updated} cliente(s). Os demais dados e o histórico foram preservados.`);
      setSelected(new Set()); setBulkConfirm(null);
    } catch (failure) { if (mounted.current) { setError((failure as Error).message); setBulkConfirm(null); } }
    finally { pending.current = false; if (mounted.current) setBusy(""); }
  }

  async function save(row: Row, fields: Partial<OperationFields>) {
    if (pending.current) throw new Error("Aguarde a alteração atual terminar de salvar.");
    pending.current = true; ++revision.current; setBusy(row.id); setError(""); setNotice("");
    try {
      const { cycle: _cycle, ...operations } = await apiJson("/api/clients/operations", "PATCH", {
        clientId: row.id, version: row.operations?.version || 0,
        fields,
      });
      if (!mounted.current) return;
      setRows(previous => previous.map(item => item.id === row.id ? { ...item, operations } : item));
      setNotice(fields.reviewStatus || fields.reviewDate ? `Conferência de ${row.name} salva.` : `Alterações de ${row.name} salvas.`);
    } catch (e) { if (mounted.current) setError((e as Error).message); throw e; }
    finally { pending.current = false; if (mounted.current) setBusy(""); }
  }

  function cell(row: Row, key: Exclude<keyof OperationFields, "channels" | "mentalMapUrl" | "googleBusinessUrl" | "reviewStatus" | "reviewDate">, type: "text" | "textarea" | "number" | "select", display: React.ReactNode, options?: { value: string; label: string }[]) {
    const fields = operationFields(row.operations?.fields);
    const value = key === "budgetCents" ? String(fields.budgetCents / 100) : key === "relationship" ? String(fields.relationship) : String(fields[key] ?? "");
    const names = { observation: "Observação", creditDueDay: "Dia de vencimento do crédito", paymentMethod: "Créditos — forma de pagamento", creditStatus: "Situação Ads", budgetCents: "ADS — orçamento (R$)", temperature: "Temperatura dos Anúncios", relationship: "Temperatura do Cliente" };
    return <InlineField label={`${names[key]} — ${row.name}`} value={value} type={type} display={display || "—"} editable={editable && !busy} options={options}
      min={key === "creditDueDay" ? 1 : key === "budgetCents" ? 0 : undefined} max={key === "creditDueDay" ? 31 : undefined} maxLength={key === "observation" ? 4000 : 200}
      onSave={async value => {
        const updated = key === "budgetCents" ? Math.round(Number(value) * 100) : key === "creditDueDay" ? value ? Number(value) : null : key === "relationship" ? value === "true" : value;
        await save(row, { [key]: updated });
      }} />;
  }

  function linkCell(row: Row, key: "mentalMapUrl" | "googleBusinessUrl", label: string) {
    const value = operationFields(row.operations?.fields)[key], href = safeOperationLink(value);
    return <div className="flex items-center gap-2">
      <InlineField label={`${label} — ${row.name}`} value={value} display={value ? "Alterar link" : "Adicionar link"} editable={editable && !busy} maxLength={2000} onSave={url => save(row, { [key]: url })} />
      {href && <a href={href} target="_blank" rel="noreferrer" aria-label={`Abrir ${label} de ${row.name}`} className="shrink-0 rounded p-1 text-accent-dark hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"><ExternalLink size={16} /></a>}
    </div>;
  }

  const visible = rows.filter(row => row.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()));

  return <section className="space-y-4">
    <div><h2 className="text-lg font-semibold">Acompanhamento de tráfego</h2><p className="mt-1 text-sm text-gray-600">Selecione o status para registrar a conferência. A data pode ser ajustada pelo calendário.</p></div>
    <div className="flex flex-wrap items-end gap-4">
      <Field label="Buscar cliente"><input className={fieldClass} value={search} onChange={e => { setSearch(e.target.value); setSelected(new Set()); }} placeholder="Nome do cliente" /></Field>
      {user?.role === "ADMIN" && <div className="flex flex-wrap items-end gap-2"><Field label="Responsável pelo relacionamento"><select className={fieldClass} value={owner} onChange={e => setOwner(e.target.value)}><option value="">Padrão da agência</option>{users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field><button className={buttonClass} disabled={!owner || !!busy} onClick={async () => {
        if (pending.current) return;
        pending.current = true; ++revision.current; setBusy("owner"); setError("");
        try { await apiJson("/api/clients/operations", "PATCH", { action: "owner", userId: owner }); setNotice("Responsável pelo relacionamento salvo."); }
        catch (e) { setError((e as Error).message); } finally { pending.current = false; setBusy(""); }
      }}>Salvar responsável</button></div>}
    </div>
    {editable && !loading && <div className="flex flex-wrap items-end gap-3 rounded-lg bg-gray-50 p-3">
      <p className="self-center text-sm text-gray-700" role="status">{selected.size} cliente(s) selecionado(s)</p>
      <Field label="Status dos selecionados"><select className={fieldClass} value={bulkStatus} onChange={e => setBulkStatus(e.target.value)} disabled={!!busy}><option value="">Não informado — reiniciar conferência</option>{REVIEW_STATUSES.map(status => <option key={status.value} value={status.value}>{status.label}</option>)}</select></Field>
      <button type="button" className={primaryClass} disabled={!selected.size || !!busy} onClick={() => setBulkConfirm({ clients: rows.filter(row => selected.has(row.id)).map(row => ({ id: row.id, version: row.operations?.version || 0 })), reviewStatus: bulkStatus })}>{busy === "bulk" ? "Aplicando…" : bulkStatus ? "Aplicar status" : "Reiniciar conferência"}</button>
      {!!selected.size && <button type="button" className={buttonClass} disabled={!!busy} onClick={() => setSelected(new Set())}>Limpar seleção</button>}
    </div>}
    <ErrorNotice error={error} />
    {error && <button type="button" className={buttonClass} disabled={!!busy} onClick={() => void load()}>Recarregar dados</button>}
    {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
    {loading ? <p role="status" className="py-12 text-sm text-gray-600">Carregando acompanhamento…</p> : <div>
      <div ref={tableRegion} role="region" aria-label="Acompanhamento dos clientes" tabIndex={0} onScroll={() => syncScroll("table")} className={`${styles.tableRegion} max-h-[65vh] overflow-auto rounded-xl border border-gray-200 bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`}>
      <table ref={table} className="w-full min-w-[3040px] border-separate border-spacing-0 text-left text-sm">
        <caption className="sr-only">Conferência por cliente. As colunas seguem o acompanhamento do Monday. A situação dos serviços é calculada a partir do Financeiro e Asaas.</caption>
        <thead className="text-xs text-gray-700"><tr>{editable && <th scope="col" className="sticky top-0 left-0 z-40 w-10 min-w-10 border-b border-r border-gray-200 bg-gray-50 p-3"><input ref={selectAll} type="checkbox" aria-label={`Selecionar todos os ${visible.length} clientes exibidos`} checked={visible.length > 0 && visible.every(row => selected.has(row.id))} disabled={!visible.length || !!busy} onChange={e => setSelected(e.target.checked ? new Set(visible.map(row => row.id)) : new Set())} className="h-4 w-4 accent-accent" /></th>}{headings.map((label, index) => <th key={label} scope="col" className={`sticky top-0 z-10 border-b border-r border-gray-200 bg-gray-50 px-3 py-3 font-semibold ${index === 0 ? `${editable ? "md:left-10" : "md:left-0"} md:z-30 w-52 min-w-52` : index === 1 ? "w-56 min-w-56" : "min-w-36"}`}>{label}</th>)}</tr></thead>
        <tbody>{visible.map(row => {
          const f = operationFields(row.operations?.fields), review = operationReviewState(row.operations);
          const operation = row.operations;
          return <tr key={row.id} className="group hover:bg-gray-50 [&>td]:border-b [&>th]:border-b [&>th]:border-gray-100 [&>td]:border-gray-100">
            {editable && <td className={`${cellClass} sticky left-0 z-30 w-10 min-w-10 bg-white group-hover:bg-gray-50`}><input type="checkbox" aria-label={`Selecionar ${row.name}`} checked={selected.has(row.id)} disabled={!!busy} onChange={e => setSelected(previous => { const next = new Set(previous); e.target.checked ? next.add(row.id) : next.delete(row.id); return next; })} className="h-4 w-4 accent-accent" /></td>}
            <th scope="row" className={`${cellClass} md:sticky ${editable ? "md:left-10" : "md:left-0"} md:z-20 w-52 min-w-52 bg-white font-medium group-hover:bg-gray-50`}><button type="button" className="text-left hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent" aria-label={`Abrir cliente ${row.name}`} onClick={() => onOpenClient(row.id)}>{row.name}</button></th>
            <td className={`${cellClass} w-56 min-w-56 bg-white group-hover:bg-gray-50`}>
              <ReviewStatusPicker value={review.reviewStatus} clientName={row.name} editable={editable} disabled={!!busy} onSave={reviewStatus => save(row, { reviewStatus })} />
            </td>
            <td className={`${cellClass} whitespace-nowrap tabular-nums`}><InlineDateCalendar label={`Data de conferência — ${row.name}`} value={review.reviewDate} editable={editable} disabled={!!busy} onSave={reviewDate => save(row, { reviewDate })} /></td>
            <td className={`${cellClass} w-64 max-w-64`} title={f.observation}><div className="line-clamp-3 break-words">{cell(row, "observation", "textarea", f.observation)}</div></td>
            <td className={`${cellClass} min-w-44`}><InlineCell label={`Canais — ${row.name}`} value={selectedChannels(f.channels)} display={<Channels value={f.channels} />} editable={editable && !busy} onSave={channels => save(row, { channels: channels.join(", ") })}>{(channels, change, saving) => <ChannelChoices value={channels} onChange={change} disabled={saving} />}</InlineCell></td>
            <td className={cellClass}>{cell(row, "creditDueDay", "number", f.creditDueDay ? `Dia ${f.creditDueDay}` : "—")}</td>
            <td className={cellClass}>{cell(row, "paymentMethod", "select", labels[f.paymentMethod], choices(["cartao", "pix", "boleto"]))}</td>
            <td className={`${cellClass} ${f.creditStatus === "vencido" ? "text-red-700" : ""}`}>{cell(row, "creditStatus", "select", labels[f.creditStatus], choices(["regular", "pendente", "vencido"]))}</td>
            <td className={cellClass} title="Situação automática dos pagamentos dos serviços no Financeiro / Asaas">{row.serviceBilling === "Sem pendências" ? "Em dia" : row.serviceBilling}</td>
            <td className={`${cellClass} whitespace-nowrap tabular-nums`}>{cell(row, "budgetCents", "number", (f.budgetCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }))}</td>
            <td className={cellClass}>{cell(row, "temperature", "select", labels[f.temperature], choices(["otimo", "bom", "ruim"]))}</td>
            <td className={cellClass}>{cell(row, "relationship", "select", f.relationship ? "Acompanhar" : "Regular", [{ value: "false", label: "Regular" }, { value: "true", label: "Acompanhar e criar tarefa de relacionamento" }])}</td>
            <td className={`${cellClass} tabular-nums text-xs text-gray-600`} title="Atualizado automaticamente ao salvar os dados ou concluir a conferência">{operation ? dateBR(operation.updatedAt) : "—"}</td>
            <td className={`${cellClass} min-w-52 text-xs`}>{row.services.filter(s => s.status !== "CANCELLED").map(service => <div key={service.id}><InlineField label={`Serviço de ${row.name}`} value={service.name || ""} display={service.name || (service.type === "RECURRING" ? "Recorrente" : "Avulso")} editable={!!user && canEdit(user, "servicos") && !busy} maxLength={200} required onSave={async name => {
              await apiJson(`/api/services/${service.id}`, "PATCH", { name }); ++revision.current;
              setRows(previous => previous.map(item => item.id === row.id ? { ...item, services: item.services.map(s => s.id === service.id ? { ...s, name } : s) } : item));
            }} /></div>)}{!row.services.some(s => s.status !== "CANCELLED") && "—"}</td>
            <td className={cellClass}>{linkCell(row, "mentalMapUrl", "Mapa mental")}</td>
            <td className={cellClass}><button className={`${buttonClass} inline-flex items-center gap-2 whitespace-nowrap`} onClick={() => setDocuments(row)}><Files size={14} />{row._count?.documents ? `${row._count.documents} arquivo(s)` : "Arquivos"}</button></td>
            <td className={cellClass}>{linkCell(row, "googleBusinessUrl", "Google Meu Negócio")}</td>
            <td className={cellClass}><div className="flex gap-2">
              <button className={buttonClass} onClick={async () => { try { setHistory(await apiJson(`/api/clients/operations?clientId=${row.id}`)); } catch (e) { setError((e as Error).message); } }}>Histórico</button>
            </div></td>
          </tr>;
        })}</tbody>
      </table>
      {!visible.length && <p className="p-8 text-sm text-gray-600">{rows.length ? "Nenhum cliente neste filtro." : "Nenhum cliente ativo para acompanhar."}</p>}
    </div><div className="rounded-b-lg border border-gray-200 bg-white px-2 pb-1 pt-2"><div className="flex items-center justify-between gap-3 text-xs text-gray-600"><p>Deslize a barra abaixo para ver as outras colunas.</p><div className="flex gap-1"><button type="button" aria-label="Rolar colunas para a esquerda" className={buttonClass} onClick={() => tableRegion.current?.scrollBy({ left: -400 })}><ChevronLeft size={16}/></button><button type="button" aria-label="Rolar colunas para a direita" className={buttonClass} onClick={() => tableRegion.current?.scrollBy({ left: 400 })}><ChevronRight size={16}/></button></div></div><div ref={bottomScroll} role="region" aria-label="Rolagem horizontal das colunas" tabIndex={0} onScroll={() => syncScroll("bottom")} className="h-5 overflow-x-scroll overflow-y-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"><div aria-hidden="true" style={{ width: scrollWidth, height: 1 }}/></div></div></div>}
    <p className="text-xs text-gray-600">Créditos e Situação Ads referem-se à verba dos anúncios. Situação Serv. vem do Financeiro / Asaas. O status e a data permanecem salvos até você alterá-los.</p>
    <Modal open={!!bulkConfirm} onClose={() => { if (!busy) setBulkConfirm(null); }} title={bulkConfirm?.reviewStatus ? "Alterar status dos selecionados" : "Reiniciar conferência"}>
      <div className="space-y-4"><p className="text-sm text-gray-700">{bulkConfirm?.reviewStatus ? `Aplicar “${REVIEW_STATUSES.find(status => status.value === bulkConfirm.reviewStatus)?.label}” a ${bulkConfirm.clients.length} cliente(s), com a data de hoje?` : `Voltar ${bulkConfirm?.clients.length || 0} cliente(s) para “Não informado” e limpar a data de conferência?`}</p><p className="text-sm text-gray-600">Observações, canais, pagamentos, anexos e histórico de conferências serão mantidos.</p><div className="flex flex-wrap justify-end gap-2"><button type="button" className={buttonClass} disabled={!!busy} onClick={() => setBulkConfirm(null)}>Cancelar</button><button type="button" className={primaryClass} disabled={!!busy} onClick={() => void saveBulk()}>{busy === "bulk" ? "Aplicando…" : "Confirmar alteração"}</button></div></div>
    </Modal>

    <Modal open={!!documents} onClose={() => { setDocuments(null); void load(); }} title={`Arquivos — ${documents?.name || "Cliente"}`}>{documents && <DocumentsPanel clientId={documents.id} />}</Modal>
    <Modal open={history !== null} onClose={() => setHistory(null)} title="Histórico de conferências"><div className="space-y-3">{history?.length ? history.map(item => <div key={item.id} className="border-b border-gray-100 pb-3 text-sm"><p className="font-medium">{REVIEW_STATUSES.find(status => status.value === item.snapshot.reviewStatus)?.label || "Conferido"} · {formatDateBR(item.snapshot.reviewDate || item.cycle)}</p><p className="text-gray-600">{item.checkedBy} · {dateBR(item.checkedAt)}</p><p className="mt-1 whitespace-pre-wrap">{item.snapshot.observation || "Conferência registrada."}</p></div>) : <p className="text-sm text-gray-600">Nenhuma conferência registrada.</p>}</div></Modal>
  </section>;
}
