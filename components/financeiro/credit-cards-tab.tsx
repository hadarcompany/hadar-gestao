"use client";

import { InlineCell, InlineField } from "@/components/ui/inline-cell";
import { apiJson, fieldClass } from "@/components/workflows/controls";
import { useState } from "react";
import { ChevronLeft, ChevronRight, CreditCard, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useAuth } from "@/contexts/auth-context";
import { canEdit } from "@/lib/permissions";
import { useFetch } from "@/lib/hooks";
import type { CreditCardInfo } from "./expense-payment-fields";
import { CardInvoicePanel } from "./card-invoice-panel";
import { getTodayKey } from "@/lib/dates";
import { shiftPeriod } from "@/lib/card-invoices";

const EMPTY_CARD = { name: "", bank: "", brand: "", color: "#FF5A00", isActive: true, closingDay: "", dueDay: "" };
const COLORS = ["#FF5A00", "#7C3AED", "#2563EB", "#059669", "#DB2777", "#1F2937"];

export function CreditCardsTab() {
  const { user } = useAuth();
  const editable = !!user && canEdit(user, "financeiro");
  const { data: cards, loading, error: loadError, refetch } = useFetch<CreditCardInfo[]>("/api/financeiro/credit-cards");
  const [showModal, setShowModal] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_CARD);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [period, setPeriod] = useState(() => getTodayKey().slice(0, 7));
  const [year, month] = period.split("-").map(Number);
  function movePeriod(offset: number) { const next = shiftPeriod({ month, year }, offset); if (next.year >= 1900 && next.year <= 9998) setPeriod(`${next.year}-${String(next.month).padStart(2, "0")}`); }

  function openCard(card?: CreditCardInfo) {
    setEditId(card?.id ?? null);
    setForm(card ? { name: card.name, bank: card.bank ?? "", brand: card.brand ?? "", color: card.color, isActive: card.isActive, closingDay: card.closingDay ? String(card.closingDay) : "", dueDay: card.dueDay ? String(card.dueDay) : "" } : EMPTY_CARD);
    setError("");
    setShowModal(true);
  }

  async function quickSave(card: CreditCardInfo, changes: Record<string, unknown>) {
    await apiJson("/api/financeiro/credit-cards", "PATCH", { id: card.id, ...changes });
    await refetch();
  }

  async function saveCard() {
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/financeiro/credit-cards", {
        method: editId ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, ...(editId ? { id: editId } : {}) }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Não foi possível salvar o cartão.");
      setShowModal(false);
      await refetch();
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível salvar o cartão."); }
    finally { setSaving(false); }
  }

  async function deleteCard(id: string) {
    setError("");
    try {
      const res = await fetch(`/api/financeiro/credit-cards?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Não foi possível excluir o cartão.");
      await refetch();
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível excluir o cartão."); }
  }

  return (
    <div className="animate-in fade-in space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-gray-500">Confira as faturas por cartão e mês de vencimento.</p>
        {editable && <button onClick={() => openCard()} className="flex items-center gap-2 px-5 py-2.5 text-sm font-bold bg-accent hover:bg-accent-dark text-white rounded-xl transition-colors">
          <Plus size={16} /> Novo Cartão
        </button>}
      </div>
      <div className="flex items-center gap-3 flex-wrap"><button type="button" aria-label="Fatura do mês anterior" onClick={() => movePeriod(-1)} className="p-2 rounded-lg border border-gray-200 hover:bg-gray-100"><ChevronLeft size={18} /></button><Input aria-label="Mês e ano da fatura" type="month" min="1900-01" max="9998-12" value={period} onChange={event => { if (/^\d{4}-\d{2}$/.test(event.target.value)) setPeriod(event.target.value); }} /><button type="button" aria-label="Fatura do próximo mês" onClick={() => movePeriod(1)} className="p-2 rounded-lg border border-gray-200 hover:bg-gray-100"><ChevronRight size={18} /></button><p className="text-xs text-gray-500">Compras no dia do fechamento entram na fatura que fecha naquele dia.</p></div>
      {(loadError || (error && !showModal)) && <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl p-4">
        {loadError ? "Não foi possível carregar os cartões." : error}
        {loadError && <button onClick={refetch} className="ml-2 underline">Tentar novamente</button>}
      </p>}
      {loading ? <div className="flex justify-center py-16"><Loader2 className="animate-spin text-accent" /></div>
        : !loadError && !cards?.length ? <div className="rounded-2xl border border-gray-200 bg-white/80 px-6 py-12 text-center">
          <CreditCard size={32} className="mx-auto mb-3 text-gray-300" />
          <p className="text-sm text-gray-500">Nenhum cartão cadastrado.</p>
          <p className="text-xs text-gray-400 mt-1">Os cartões cadastrados ficam disponíveis nas despesas fixas e avulsas.</p>
        </div>
        : <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {cards?.map((card) => <div key={card.id} className="overflow-hidden rounded-2xl border border-gray-200 bg-white/80">
            <div className="min-h-40 p-6 text-white flex flex-col justify-between gap-6" style={{ backgroundColor: card.color }}>
              <div className="flex justify-between items-center gap-3"><CreditCard size={27} /><span className="text-xs bg-black/30 rounded-full px-2.5 py-1"><InlineField className="hover:bg-black/20 focus-visible:ring-white/80" label={`Status do cartão — ${card.name}`} type="select" value={String(card.isActive)} display={card.isActive ? "Ativo" : "Inativo"} editable={editable} options={[{value:"true",label:"Ativo"},{value:"false",label:"Inativo"}]} onSave={value => quickSave(card, { isActive: value === "true" })} /></span></div>
              <div className="min-w-0 rounded-lg bg-black/25 p-3">
                <h3 className="font-bold text-lg break-words"><InlineField className="hover:bg-black/20 focus-visible:ring-white/80" label={`Nome do cartão — ${card.name}`} value={card.name} display={card.name} editable={editable} required maxLength={100} onSave={name => quickSave(card, { name })} /></h3>
                <p className="text-xs text-white/90 mt-1 break-words"><InlineField className="hover:bg-black/20 focus-visible:ring-white/80" label={`Banco — ${card.name}`} value={card.bank || ""} display={card.bank || "Banco não informado"} editable={editable} maxLength={100} onSave={bank => quickSave(card, { bank })} /><InlineField className="hover:bg-black/20 focus-visible:ring-white/80" label={`Bandeira — ${card.name}`} value={card.brand || ""} display={card.brand || "Bandeira não informada"} editable={editable} maxLength={50} onSave={brand => quickSave(card, { brand })} /></p>
              </div>
            </div>
            <div className="p-4 text-xs text-gray-600"><InlineCell label={`Fechamento e vencimento — ${card.name}`} value={{ closingDay: String(card.closingDay || ""), dueDay: String(card.dueDay || "") }} display={<span className="flex flex-wrap gap-x-4"><span>Fecha: {card.closingDay ? "dia " + card.closingDay : "não informado"}</span><span>Vence: {card.dueDay ? "dia " + card.dueDay : "não informado"}</span></span>} editable={editable} onSave={value => quickSave(card, { closingDay: Number(value.closingDay), dueDay: Number(value.dueDay) })}>
              {(draft, change, busy) => <fieldset disabled={busy} className="space-y-3"><label className="block text-sm text-gray-700">Dia de fechamento<input aria-label="Dia de fechamento" type="number" min={1} max={31} required className={fieldClass} value={draft.closingDay} onChange={e => change({ ...draft, closingDay: e.target.value })} /></label><label className="block text-sm text-gray-700">Dia de vencimento<input aria-label="Dia de vencimento" type="number" min={1} max={31} required className={fieldClass} value={draft.dueDay} onChange={e => change({ ...draft, dueDay: e.target.value })} /></label><p className="text-xs text-gray-500">As compras são redistribuídas pelas datas do cartão. Os pagamentos registrados permanecem na fatura informada.</p></fieldset>}
            </InlineCell></div>
            <CardInvoicePanel key={`${card.id}:${period}:${card.closingDay}:${card.dueDay}`} card={card} month={month} year={year} editable={editable} />
            {editable && <div className="flex justify-end gap-4 p-4">
              <button onClick={() => openCard(card)} className="flex items-center gap-1 text-xs font-bold text-gray-500 hover:text-accent"><Pencil size={13} /> Editar</button>
              <button onClick={() => setDeleteId(card.id)} className="flex items-center gap-1 text-xs font-bold text-gray-500 hover:text-red-600"><Trash2 size={13} /> Excluir</button>
            </div>}
          </div>)}
        </div>}
      <Modal open={showModal} onClose={() => { if (!saving) setShowModal(false); }} title={editId ? "Editar Cartão" : "Novo Cartão"}>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); saveCard(); }}>
          <Input label="Nome do cartão" placeholder="Ex: Nubank Empresa" required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <div className="grid grid-cols-2 gap-4">
            <Input label="Banco (opcional)" placeholder="Ex: Nubank" maxLength={100} value={form.bank} onChange={(e) => setForm({ ...form, bank: e.target.value })} />
            <Input label="Bandeira (opcional)" placeholder="Ex: Mastercard" maxLength={50} value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Dia de fechamento da fatura" aria-label="Dia de fechamento da fatura" type="number" min="1" max="31" required value={form.closingDay} onChange={e => setForm({ ...form, closingDay: e.target.value })} />
            <Input label="Dia de vencimento da fatura" aria-label="Dia de vencimento da fatura" type="number" min="1" max="31" required value={form.dueDay} onChange={e => setForm({ ...form, dueDay: e.target.value })} />
          </div>
          <p className="text-xs text-gray-500">Em meses mais curtos, usamos o último dia do mês. Alterar estas datas recalcula a distribuição das compras; valores pagos permanecem no cartão e mês informados.</p>
          <fieldset className="space-y-2">
            <legend className="text-xs text-gray-500 uppercase tracking-wider font-medium">Cor do cartão</legend>
            <div className="flex flex-wrap gap-2 items-center">
              {COLORS.map((color) => <button key={color} type="button" aria-label={`Usar cor ${color}`} aria-pressed={form.color === color}
                onClick={() => setForm({ ...form, color })} style={{ backgroundColor: color }}
                className={`h-8 w-8 rounded-full border-2 ${form.color === color ? "ring-2 ring-accent ring-offset-2 border-white" : "border-transparent"}`} />)}
              <input aria-label="Cor personalizada do cartão" type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} className="h-8 w-10 cursor-pointer" />
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-sm text-gray-600">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Cartão ativo
          </label>
          <p className="text-xs text-gray-500">Cartões inativos permanecem no histórico das despesas e deixam de aparecer para novos lançamentos.</p>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
            <button type="button" disabled={saving} onClick={() => setShowModal(false)} className="px-5 py-2 text-sm text-gray-500 hover:bg-gray-100 rounded-xl">Cancelar</button>
            <button type="submit" disabled={saving || !form.name.trim()} className="px-6 py-2 text-sm bg-accent hover:bg-accent-dark disabled:opacity-40 text-white font-bold rounded-xl">
              {saving ? "Salvando..." : editId ? "Salvar alterações" : "Cadastrar Cartão"}
            </button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog open={!!deleteId} title="Excluir Cartão" message="Deseja excluir este cartão? Cartões com despesas vinculadas devem ser desativados para manter o histórico."
        confirmLabel="Excluir" cancelLabel="Cancelar" onConfirm={() => { const id = deleteId!; setDeleteId(null); deleteCard(id); }} onCancel={() => setDeleteId(null)} />
    </div>
  );
}
