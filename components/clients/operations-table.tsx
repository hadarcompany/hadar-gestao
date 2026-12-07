"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ExternalLink, Files } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { InlineCell, InlineField } from "@/components/ui/inline-cell";
import { canEdit } from "@/lib/permissions";
import { clearLookups, lookupJson } from "@/lib/lookup-client";
import { Modal } from "@/components/ui/modal";
import { DocumentsPanel } from "@/components/clients/documents-panel";
import { apiJson, fieldClass, buttonClass, primaryClass, ErrorNotice, Field } from "@/components/workflows/controls";
import { AD_CHANNELS, EMPTY_OPERATION_FIELDS, operationFields, safeOperationLink, selectedChannels, type OperationFields } from "@/lib/client-operations";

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
const headings = ["Conferência", "Clientes", "Observação", "Canais", "Data de vencimento", "Créditos", "Situação Ads", "Situação Serv.", "ADS", "Temperatura dos Anúncios", "Temperatura do Cliente", "Último update", "Serviços Contratados", "MAPA MENTAL", "Arquivos", "Google Meu Negócio", "Ações"];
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

export function OperationsTable() {
  const { user } = useAuth();
  const [rows, setRows] = useState<Row[]>([]), [cycle, setCycle] = useState(""), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [search, setSearch] = useState(""), [onlyPending, setOnlyPending] = useState(false), [busy, setBusy] = useState("");
  const [editing, setEditing] = useState<Row | null>(null), [draft, setDraft] = useState(EMPTY_OPERATION_FIELDS), [budget, setBudget] = useState("0");
  const [owner, setOwner] = useState(""), [users, setUsers] = useState<{ id: string; name: string }[]>([]);
  const [history, setHistory] = useState<ReviewHistory[] | null>(null), [documents, setDocuments] = useState<Row | null>(null), [notice, setNotice] = useState("");
  // Discard GETs started before a save. Old refreshes must not put a confirmed
  // row back to pending, or replace a form while someone is editing it.
  const revision = useRef(0), pending = useRef(false), editingRef = useRef(false), mounted = useRef(false);
  const editable = !!user && canEdit(user, "clientes");

  async function load() {
    if (pending.current) return;
    const generation = ++revision.current;
    try {
      const data = await apiJson("/api/clients/operations");
      if (!mounted.current || generation !== revision.current) return;
      setRows(data.clients); setCycle(data.cycle); setOwner(data.ownerId || ""); setError("");
    } catch (e) { if (mounted.current && generation === revision.current) setError((e as Error).message); }
    finally { if (mounted.current && generation === revision.current) setLoading(false); }
  }
  useEffect(() => {
    mounted.current = true;
    void load(); lookupJson("/api/users").then(data => { if (mounted.current) setUsers(data); }).catch(() => {});
    const timer = window.setInterval(() => { if (document.visibilityState === "visible" && !editingRef.current) void load(); }, 60000);
    return () => { mounted.current = false; ++revision.current; clearInterval(timer); };
  }, []);

  function closeEditor() { if (!pending.current) { setEditing(null); editingRef.current = false; } }
  async function save(row: Row, fields?: Partial<OperationFields>, checked?: boolean) {
    if (pending.current) throw new Error("Aguarde a alteração atual terminar de salvar.");
    pending.current = true; ++revision.current; setBusy(row.id); setError(""); setNotice("");
    try {
      const { cycle: savedCycle, ...operations } = await apiJson("/api/clients/operations", "PATCH", {
        clientId: row.id, version: row.operations?.version || 0,
        ...(fields ? { fields } : {}), ...(checked === undefined ? {} : { checked }),
      });
      if (!mounted.current) return;
      setCycle(savedCycle); setRows(previous => previous.map(item => item.id === row.id ? { ...item, operations } : item));
      setEditing(null); editingRef.current = false;
      setNotice(checked === true ? `Conferência de ${row.name} concluída neste ciclo.` : checked === false ? `${row.name} voltou a ficar pendente neste ciclo.` : `Alterações de ${row.name} salvas.`);
    } catch (e) { if (mounted.current) setError((e as Error).message); throw e; }
    finally { pending.current = false; if (mounted.current) setBusy(""); }
  }

  function cell(row: Row, key: Exclude<keyof OperationFields, "channels" | "mentalMapUrl" | "googleBusinessUrl">, type: "text" | "textarea" | "number" | "select", display: React.ReactNode, options?: { value: string; label: string }[]) {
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

  const visible = rows.filter(row => row.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()) && (!onlyPending || row.operations?.checkedCycle !== cycle));
  const checkedCount = rows.filter(row => row.operations?.checkedCycle === cycle).length;
  function submitForm(checked?: boolean) {
    if (!editing) return;
    if (!/^\d+([.,]\d{1,2})?$/.test(budget.trim())) { setError("Informe o orçamento com até duas casas decimais. Ex.: 400,50."); return; }
    void save(editing, { ...draft, budgetCents: Math.round(Number(budget.replace(",", ".")) * 100) }, checked).catch(() => {});
  }

  return <section className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><h2 className="text-lg font-semibold">Acompanhamento de tráfego</h2><p className="mt-1 text-sm text-gray-600">Ciclo de {cycle.split("-").reverse().join("/")} · nova conferência às segundas, quartas e sextas.</p><p className="mt-1 text-sm text-gray-600">{checkedCount} de {rows.length} clientes conferidos neste ciclo.</p></div>
      <button className={buttonClass} disabled={!!busy} onClick={() => void load()}>Atualizar tabela</button>
    </div>
    <div className="flex flex-wrap items-end gap-4">
      <Field label="Buscar cliente"><input className={fieldClass} value={search} onChange={e => setSearch(e.target.value)} placeholder="Nome do cliente" /></Field>
      <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-accent" checked={onlyPending} onChange={e => setOnlyPending(e.target.checked)} />Somente pendentes no ciclo</label>
      {user?.role === "ADMIN" && <div className="flex flex-wrap items-end gap-2"><Field label="Responsável pelo relacionamento"><select className={fieldClass} value={owner} onChange={e => setOwner(e.target.value)}><option value="">Padrão da agência</option>{users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field><button className={buttonClass} disabled={!owner || !!busy} onClick={async () => {
        if (pending.current) return;
        pending.current = true; ++revision.current; setBusy("owner"); setError("");
        try { await apiJson("/api/clients/operations", "PATCH", { action: "owner", userId: owner }); setNotice("Responsável pelo relacionamento salvo."); }
        catch (e) { setError((e as Error).message); } finally { pending.current = false; setBusy(""); }
      }}>Salvar responsável</button></div>}
    </div>
    <p className="text-sm text-gray-600">Edite os dados clicando nas células. Ao terminar a revisão do cliente, clique em <strong>Concluir conferência</strong>.</p>
    <ErrorNotice error={error} />
    {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
    {loading ? <p role="status" className="py-12 text-sm text-gray-600">Carregando acompanhamento…</p> : <div role="region" aria-label="Acompanhamento dos clientes" tabIndex={0} className="max-h-[70vh] overflow-auto rounded-xl border border-gray-200 bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
      <table className="w-full min-w-[2700px] border-separate border-spacing-0 text-left text-sm">
        <caption className="sr-only">Conferência por cliente. As colunas seguem o acompanhamento do Monday. A situação dos serviços é calculada a partir do Financeiro e Asaas.</caption>
        <thead className="text-xs text-gray-700"><tr>{headings.map((label, index) => <th key={label} scope="col" className={`sticky top-0 z-10 border-b border-r border-gray-200 bg-gray-50 px-3 py-3 font-semibold ${index === 0 ? "md:left-0 md:z-30 w-44 min-w-44" : index === 1 ? "md:left-44 md:z-30 w-52 min-w-52" : "min-w-36"}`}>{label}</th>)}</tr></thead>
        <tbody>{visible.map(row => {
          const f = operationFields(row.operations?.fields), checked = row.operations?.checkedCycle === cycle;
          const operation = row.operations;
          return <tr key={row.id} className="group hover:bg-gray-50 [&>td]:border-b [&>th]:border-b [&>th]:border-gray-100 [&>td]:border-gray-100">
            <td className={`${cellClass} md:sticky md:left-0 md:z-20 w-44 min-w-44 bg-white group-hover:bg-gray-50`}>
              <div className="flex items-start gap-2">
                <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-accent" aria-label={`Conferir ${row.name}`} checked={checked} disabled={!editable || !!busy} onChange={e => { void save(row, undefined, e.target.checked).catch(() => {}); }} />
                <div className="min-w-0"><span className={`inline-flex items-center gap-1 text-sm font-medium ${checked ? "text-emerald-800" : "text-gray-700"}`}>{checked && <Check size={14} />}{busy === row.id ? "Salvando…" : checked ? "Conferido" : "Pendente"}</span>
                  {checked && operation?.checkedAt && <span className="mt-0.5 block text-xs text-gray-600" title={dateBR(operation.checkedAt)}>{operation.checkedBy} · {new Date(operation.checkedAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>}
                  {!checked && editable && <button type="button" className="mt-1 block rounded text-left text-xs font-medium text-accent-dark underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50" disabled={!!busy} onClick={() => { void save(row, undefined, true).catch(() => {}); }}>Concluir conferência</button>}
                </div>
              </div>
            </td>
            <th scope="row" className={`${cellClass} md:sticky md:left-44 md:z-20 w-52 min-w-52 bg-white font-medium group-hover:bg-gray-50`}><InlineField label={`Nome do cliente — ${row.name}`} value={row.name} display={row.name} editable={editable && !busy} required maxLength={200} onSave={async name => {
              const client = await apiJson(`/api/clients/${row.id}`, "PATCH", { name: name.trim() });
              ++revision.current; setRows(previous => previous.map(item => item.id === row.id ? { ...item, name: client.name } : item)); clearLookups();
            }} /></th>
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
              {editable && <button className={buttonClass} disabled={!!busy} onClick={() => { ++revision.current; editingRef.current = true; setEditing(row); setDraft(f); setBudget(String(f.budgetCents / 100)); }}>Editar</button>}
              <button className={buttonClass} onClick={async () => { try { setHistory(await apiJson(`/api/clients/operations?clientId=${row.id}`)); } catch (e) { setError((e as Error).message); } }}>Histórico</button>
            </div></td>
          </tr>;
        })}</tbody>
      </table>
      {!visible.length && <p className="p-8 text-sm text-gray-600">{onlyPending && rows.length && !search ? "Todos os clientes foram conferidos neste ciclo." : "Nenhum cliente neste filtro."}</p>}
    </div>}
    <p className="text-xs text-gray-600">Créditos e Situação Ads referem-se à verba dos anúncios. Situação Serv. vem do Financeiro / Asaas. A conferência volta a ficar pendente no próximo ciclo, mantendo o histórico.</p>

    <Modal open={!!editing} onClose={closeEditor} title={editing?.name || "Acompanhamento"}>
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); submitForm(true); }}>
        <ErrorNotice error={error} />
        <Field label="Observação"><textarea className={fieldClass} rows={3} maxLength={4000} value={draft.observation} onChange={e => setDraft({ ...draft, observation: e.target.value })} /></Field>
        <ChannelChoices value={selectedChannels(draft.channels)} onChange={channels => setDraft({ ...draft, channels: channels.join(", ") })} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Data de vencimento — dia do mês"><input type="number" min={1} max={31} className={fieldClass} value={draft.creditDueDay || ""} onChange={e => setDraft({ ...draft, creditDueDay: e.target.value ? Number(e.target.value) : null })} /></Field>
          <Field label="ADS — orçamento de anúncios (R$)"><input inputMode="decimal" className={fieldClass} value={budget} onChange={e => setBudget(e.target.value)} /></Field>
        </div>
        {([['paymentMethod', 'Créditos — forma de pagamento', ['cartao', 'pix', 'boleto']], ['creditStatus', 'Situação Ads', ['regular', 'pendente', 'vencido']], ['temperature', 'Temperatura dos Anúncios', ['otimo', 'bom', 'ruim']]] as const).map(([key, label, options]) => <Field key={key} label={label}><select className={fieldClass} value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })}><option value="">Não informado</option>{options.map(option => <option value={option} key={option}>{labels[option]}</option>)}</select></Field>)}
        <Field label="Mapa mental"><input type="url" className={fieldClass} value={draft.mentalMapUrl} maxLength={2000} placeholder="https://…" onChange={e => setDraft({ ...draft, mentalMapUrl: e.target.value })} /></Field>
        <Field label="Google Meu Negócio"><input type="url" className={fieldClass} value={draft.googleBusinessUrl} maxLength={2000} placeholder="https://…" onChange={e => setDraft({ ...draft, googleBusinessUrl: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.relationship} onChange={e => setDraft({ ...draft, relationship: e.target.checked })} />Sinalizar relacionamento e criar acompanhamento</label>
        <p className="text-xs text-gray-600">A sinalização usa uma única tarefa em aberto por cliente. “Salvar e conferir” conclui a revisão deste ciclo.</p>
        <div className="flex flex-wrap justify-end gap-2"><button type="button" className={buttonClass} disabled={!!busy} onClick={e => { if (e.currentTarget.form?.reportValidity()) submitForm(); }}>Salvar alterações</button><button className={primaryClass} disabled={!!busy}>{busy ? "Salvando…" : "Salvar e conferir"}</button></div>
      </form>
    </Modal>
    <Modal open={!!documents} onClose={() => { setDocuments(null); void load(); }} title={`Arquivos — ${documents?.name || "Cliente"}`}>{documents && <DocumentsPanel clientId={documents.id} />}</Modal>
    <Modal open={history !== null} onClose={() => setHistory(null)} title="Histórico de conferências"><div className="space-y-3">{history?.length ? history.map(item => <div key={item.id} className="border-b border-gray-100 pb-3 text-sm"><p className="font-medium">Ciclo de {item.cycle.split("-").reverse().join("/")}</p><p className="text-gray-600">{item.checkedBy} · {dateBR(item.checkedAt)}</p><p className="mt-1 whitespace-pre-wrap">{item.snapshot.observation || "Conferência registrada."}</p></div>) : <p className="text-sm text-gray-600">Nenhuma conferência registrada.</p>}</div></Modal>
  </section>;
}
