"use client";

import { useMemo, useState } from "react";
import { Plus, Pencil, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { apiJson, buttonClass, ErrorNotice, fieldClass, primaryClass } from "@/components/workflows/controls";
import { formatDateKeyBR, getTodayKey, toDateKey } from "@/lib/dates";
import { sumMoney } from "@/lib/finance-money";
import { contractInMonth, contractLastDay, contractState, SERVICE_CATEGORIES, serviceCategory, servicePortfolio, type ServiceContract } from "@/lib/service-contracts";

const currency = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const states: Record<string, string> = { IN_PROGRESS: "Em andamento", SCHEDULED: "A iniciar", EXPIRED: "Encerrado", COMPLETED: "Concluído", CANCELLED: "Cancelado", CHURN: "Churn" };

export function ServicePortfolio<T extends ServiceContract>({ services, clients, financialVisible, editable, quickAllowed, onEdit, onSaved }: {
  services: T[]; clients: { id: string; name: string }[]; financialVisible: boolean; editable: boolean;
  quickAllowed: boolean; onEdit: (service: T) => void; onSaved: () => Promise<void>;
}) {
  const [month, setMonth] = useState(() => getTodayKey().slice(0, 7));
  const [selected, setSelected] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ category: "Totem", quickClientName: "", monthlyValue: "", contractMonths: "", startDate: getTodayKey(), creationId: "" });
  const groups = useMemo(() => servicePortfolio(services, month), [services, month]);
  const visibleGroups = groups.filter(g => !selected || g.category === selected);
  const contracts = visibleGroups.flatMap(g => g.contracts).filter(s => `${s.client.name} ${s.name || ""}`.toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR")));
  const active = visibleGroups.flatMap(g => g.active);
  const monthly = sumMoney(visibleGroups.map(g => g.monthly));
  const categories = [...new Set([...SERVICE_CATEGORIES, ...groups.map(g => g.category)])];

  function openQuick() {
    setForm({ category: selected || "Totem", quickClientName: "", monthlyValue: "", contractMonths: "", startDate: getTodayKey(), creationId: crypto.randomUUID() });
    setError(""); setOpen(true);
  }

  async function saveQuick(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    try {
      await apiJson("/api/services", "POST", { ...form, name: form.category, type: "RECURRING" });
      setOpen(false);
      setSelected("");
      await onSaved();
    } catch (error) { setError(error instanceof Error ? error.message : "Não foi possível salvar o contrato."); }
    finally { setBusy(false); }
  }

  return <section className="space-y-5 pb-20" aria-label="Contratos por serviço">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="text-lg font-semibold text-gray-800">Contratos por serviço</h2><p className="mt-1 text-sm text-gray-500">Clientes, vigência e mensalidades de cada serviço.</p></div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-xs text-gray-500">Mês de referência<input className={fieldClass} aria-label="Mês de referência" type="month" min="1900-01" max="9998-12" value={month} required onChange={e => { if (/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value) && Number(e.target.value.slice(0, 4)) >= 1900 && Number(e.target.value.slice(0, 4)) <= 9998) setMonth(e.target.value); }} /></label>
        {quickAllowed && <button onClick={openQuick} className={`${buttonClass} flex items-center gap-2`}><Plus size={15} /> Cadastro rápido</button>}
      </div>
    </div>

    <div className="grid grid-cols-2 divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white lg:grid-cols-3 lg:divide-x lg:divide-y-0">
      <div className="col-span-2 p-5 lg:col-span-1"><p className="text-xs text-gray-500">{financialVisible ? "Mensalidades previstas" : "Contratos no mês"}</p><p className="mt-2 text-2xl font-semibold tabular-nums text-gray-800">{financialVisible ? currency(monthly) : active.length}</p></div>
      <div className="p-5"><p className="text-xs text-gray-500">Clientes no mês</p><p className="mt-2 text-2xl font-semibold tabular-nums text-gray-800">{new Set(active.map(s => s.clientId)).size}</p></div>
      <div className="p-5"><p className="text-xs text-gray-500">Serviços com contratos no mês</p><p className="mt-2 text-2xl font-semibold tabular-nums text-gray-800">{visibleGroups.filter(g => g.active.length).length}</p></div>
    </div>
    {financialVisible && <p className="text-xs text-gray-500">Previsão contratada, sem rateio diário. Contratos com prazo fixo geram uma mensalidade por mês da duração cadastrada; os demais continuam até serem encerrados. Recebimentos confirmados ficam no Asaas.</p>}

    <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
      <table className="w-full text-sm">
        <thead><tr className="border-b border-gray-200 text-left text-xs text-gray-500"><th className="px-5 py-3 font-medium">Serviço</th><th className="px-5 py-3 text-right font-medium">Clientes no mês</th><th className="px-5 py-3 text-right font-medium">Contratos no mês</th>{financialVisible && <th className="px-5 py-3 text-right font-medium">Mensalidades previstas</th>}</tr></thead>
        <tbody>{groups.map(group => <tr key={group.category} className="border-b border-gray-100 last:border-0 hover:bg-gray-50" aria-selected={selected === group.category}>
          <td className="px-5 py-3"><button className="text-left font-medium text-accent-dark hover:underline" onClick={() => setSelected(selected === group.category ? "" : group.category)}>{group.category}</button></td>
          <td className="px-5 py-3 text-right tabular-nums">{group.clients}</td><td className="px-5 py-3 text-right tabular-nums">{group.active.length}</td>
          {financialVisible && <td className="whitespace-nowrap px-5 py-3 text-right font-medium tabular-nums">{currency(group.monthly)}</td>}
        </tr>)}</tbody>
      </table>
      {!groups.length && <p className="p-6 text-sm text-gray-500">Nenhum contrato recorrente cadastrado. Use Novo serviço ou Cadastro rápido para começar.</p>}
    </div>

    <div className="flex flex-wrap items-end gap-3">
      <label className="min-w-[180px] space-y-1 text-xs text-gray-500">Serviço<select aria-label="Filtrar serviço" className={fieldClass} value={selected} onChange={e => setSelected(e.target.value)}><option value="">Todos os serviços</option>{groups.map(g => <option key={g.category}>{g.category}</option>)}</select></label>
      <label className="min-w-[180px] flex-1 space-y-1 text-xs text-gray-500">Buscar cliente<input className={fieldClass} type="search" placeholder="Nome do cliente" value={query} onChange={e => setQuery(e.target.value)} /></label>
    </div>
    <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
      <table className="w-full min-w-[780px] text-sm">
        <thead><tr className="border-b border-gray-200 text-left text-xs text-gray-500"><th className="px-5 py-3 font-medium">Cliente / serviço</th><th className="px-5 py-3 font-medium">Recorrência</th><th className="px-5 py-3 font-medium">Vigência</th>{financialVisible && <th className="px-5 py-3 text-right font-medium">Mensalidade</th>}<th className="px-5 py-3 font-medium">Situação</th><th className="px-3 py-3 font-medium">Ações</th></tr></thead>
        <tbody>{contracts.map(service => {
          const state = contractState(service);
          return <tr key={service.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
            <td className="max-w-[300px] px-5 py-4"><p className="break-words font-medium text-gray-800">{service.client.name}</p><p className="mt-1 text-xs text-gray-500">{serviceCategory(service)}{service.name && service.name !== serviceCategory(service) ? ` · ${service.name}` : ""}</p></td>
            <td className="px-5 py-4 text-gray-600">Mensal<p className="mt-1 text-xs text-gray-500">{service.contractMonths ? `${service.fixedTerm ? "Prazo: " : "Renova a cada "}${service.contractMonths} ${service.contractMonths === 1 ? "mês" : "meses"}` : "Sem prazo definido"}</p></td>
            <td className="whitespace-nowrap px-5 py-4 text-gray-600">{service.startDate ? formatDateKeyBR(toDateKey(service.startDate)) : "Início não informado"}<p className="mt-1 text-xs text-gray-500">{contractLastDay(service) ? `até ${formatDateKeyBR(contractLastDay(service))}` : service.nextRenewal ? `Renovação: ${formatDateKeyBR(toDateKey(service.nextRenewal))}` : "Sem data final"}</p></td>
            {financialVisible && <td className="whitespace-nowrap px-5 py-4 text-right tabular-nums">{service.monthlyValue == null ? "—" : currency(service.monthlyValue)}<p className="mt-1 text-xs text-gray-500">{contractInMonth(service, month) ? "Prevista no mês" : "Fora da previsão do mês"}</p></td>}
            <td className="whitespace-nowrap px-5 py-4"><span className={`text-xs ${state === "IN_PROGRESS" ? "text-emerald-600" : "text-gray-500"}`}>{states[state] || state}</span></td>
            <td className="px-3 py-4">{editable && <button className={`${buttonClass} inline-flex items-center gap-2`} onClick={() => onEdit(service)} aria-label={`Editar contrato de ${service.client.name}`}><Pencil size={13} /> Editar</button>}</td>
          </tr>;
        })}</tbody>
      </table>
      {!contracts.length && <p className="p-6 text-sm text-gray-500">Nenhum contrato encontrado para este filtro.</p>}
    </div>

    <Modal open={open} onClose={() => { if (!busy) setOpen(false); }} title="Cadastro rápido de contrato" size="md">
      <form onSubmit={saveQuick} className="space-y-4">
        <p className="text-sm text-gray-500">Cadastre o cliente pelo nome e defina a mensalidade por um prazo fixo. Você poderá completar os outros dados depois.</p>
        <label className="block space-y-1.5 text-sm text-gray-700">Serviço<input className={fieldClass} list="quick-service-categories" value={form.category} required maxLength={80} onChange={e => setForm({ ...form, category: e.target.value })} /></label>
        <datalist id="quick-service-categories">{categories.map(c => <option key={c} value={c} />)}</datalist>
        <Input label="Nome do cliente" aria-label="Nome do cliente" list="quick-service-clients" value={form.quickClientName} maxLength={200} required onChange={e => setForm({ ...form, quickClientName: e.target.value })} />
        <datalist id="quick-service-clients">{clients.map(c => <option key={c.id} value={c.name} />)}</datalist>
        <p className="text-xs text-gray-500">Um cliente já cadastrado com o mesmo nome será vinculado ao contrato.</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Mensalidade (R$)" aria-label="Mensalidade (R$)" type="number" min="0.01" step="0.01" required value={form.monthlyValue} onChange={e => setForm({ ...form, monthlyValue: e.target.value })} />
          <Input label="Quantidade de meses" aria-label="Quantidade de meses" type="number" min="1" max="1200" step="1" required value={form.contractMonths} onChange={e => setForm({ ...form, contractMonths: e.target.value })} />
        </div>
        <Input label="Início do contrato" aria-label="Início do contrato" type="date" required value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} />
        <ErrorNotice error={error} />
        <div className="flex justify-end gap-3 border-t border-gray-200 pt-4"><button className={buttonClass} type="button" disabled={busy} onClick={() => setOpen(false)}>Cancelar</button><button className={`${primaryClass} flex items-center gap-2`} disabled={busy} type="submit">{busy && <Loader2 size={14} className="animate-spin" />} {busy ? "Salvando…" : "Salvar contrato"}</button></div>
      </form>
    </Modal>
  </section>;
}
