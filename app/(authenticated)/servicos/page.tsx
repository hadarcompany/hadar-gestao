"use client";
import { BrandLoading } from "@/components/brand/loading-screen";

import { InlineField } from "@/components/ui/inline-cell";
import { apiJson, ErrorNotice } from "@/components/workflows/controls";
import { useAuth } from "@/contexts/auth-context";
import { useInstance } from "@/contexts/brand-context";
import { ServicePortfolio } from "@/components/services/service-portfolio";
import { SERVICE_CATEGORIES, serviceCategory } from "@/lib/service-contracts";
import { canEdit } from "@/lib/permissions";
import { ClientIdentity } from "@/components/clients/client-identity";
import Link from "next/link";
import { useState, useEffect, useCallback } from "react";
import { PageHeader } from "@/components/page-header";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import {
  Plus, Loader2, Repeat, Briefcase, Trash2, Calendar,
  CheckSquare, Square, DollarSign, Pencil, ReceiptText, CircleCheckBig, Clock3, TriangleAlert, ExternalLink,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

interface ServiceData {
  id: string;
  type: "RECURRING" | "FREELANCER";
  name: string | null;
  category?: string | null;
  fixedTerm?: boolean;
  contractMonths: number | null;
  monthlyValue: number | null;
  startDate: string | null;
  nextRenewal: string | null;
  metaAds: boolean;
  googleAds: boolean;
  deliveriesPerWeek: number | null;
  deliveryTypes: string[];
  freelancerType: string | null;
  freelancerTypeCustom: string | null;
  totalValue: number | null;
  paymentMethod: string | null;
  installments: number | null;
  status: string;
  dataPrimeiraParcela: string | null;
  clientId: string;
  client: { id: string; name: string; logoUrl?: string | null };
  createdAt: string;
  asaas: null | {
    billed: number;
    paid: number;
    pending: number;
    overdue: number;
    chargeCount: number;
    invoiceUrl: string | null;
    status: "PAID" | "PENDING" | "OVERDUE" | "NOT_FOUND";
    contracted: number;
    difference: number;
  };
}

interface ClientOption {
  id: string;
  name: string;
}

const freelancerTypeLabels: Record<string, string> = {
  LANDING_PAGE: "Landing Page",
  GOOGLE_MEU_NEGOCIO: "Google Meu Negocio",
  VIDEO: "Video",
  FOTO: "Foto",
  OUTRO: "Outro",
};

const statusLabels: Record<string, string> = {
  IN_PROGRESS: "Em andamento",
  COMPLETED: "Concluido",
  CANCELLED: "Cancelado",
  CHURN: "Churn",
};

const statusColors: Record<string, string> = {
  IN_PROGRESS: "bg-blue-500/20 text-blue-600",
  COMPLETED: "bg-emerald-500/20 text-emerald-600",
  CANCELLED: "bg-red-500/20 text-red-600",
  CHURN: "bg-orange-500/20 text-orange-600",
};

const STATUS_OPTIONS_RECURRING = [
  { value: "IN_PROGRESS", label: "Em andamento" },
  { value: "CANCELLED", label: "Cancelado" },
  { value: "CHURN", label: "Churn (Rescisao)" },
];

const STATUS_OPTIONS_FREELANCER = [
  { value: "IN_PROGRESS", label: "Em andamento" },
  { value: "COMPLETED", label: "Concluido" },
  { value: "CANCELLED", label: "Cancelado" },
];

const DELIVERY_TYPE_OPTIONS = ["Reels", "Carrossel", "Post", "Stories", "Video", "Foto"];

const asaasStatus = {
  PAID: { label: "Pago", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  PENDING: { label: "Aguardando", className: "bg-amber-50 text-amber-700 border-amber-200" },
  OVERDUE: { label: "Vencido", className: "bg-red-50 text-red-700 border-red-200" },
  NOT_FOUND: { label: "Sem cobrança", className: "bg-gray-50 text-gray-500 border-gray-200" },
};

function currency(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function AsaasStatus({ service }: { service: ServiceData }) {
  if (!service.asaas) return null;
  const status = asaasStatus[service.asaas.status];
  const hasDifference = service.type === "RECURRING" && service.status === "IN_PROGRESS" && Math.abs(service.asaas.difference) >= 0.01;
  return (
    <div className="min-w-[145px]">
      <div className="flex items-center gap-2">
        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${status.className}`}>{status.label}</span>
        {service.asaas.billed > 0 && <span className="text-xs font-semibold text-gray-700">{currency(service.asaas.billed)}</span>}
      </div>
      {hasDifference && (
        <p className="mt-1 text-[10px] font-medium text-orange-600">
          {service.asaas.billed === 0 ? "Serviço ativo sem cobrança neste mês" : `Diferença de ${currency(Math.abs(service.asaas.difference))}`}
        </p>
      )}
    </div>
  );
}

export default function ServicosPage() {
  const { user } = useAuth();
  const editable = !!user && canEdit(user, "servicos");
  const financeEditable = editable && !!user && canEdit(user, "financeiro");
  const [services, setServices] = useState<ServiceData[]>([]);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [loading, setLoading] = useState(true);
  const brand = useInstance();
  const isNavy = brand === "hadar";
  const [activeTab, setActiveTab] = useState<"PORTFOLIO" | "RECURRING" | "FREELANCER">(isNavy ? "PORTFOLIO" : "RECURRING");
  const createType = activeTab === "PORTFOLIO" ? "RECURRING" : activeTab;
  const [error, setError] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState<string | null>(null);
  const [deleteServiceId, setDeleteServiceId] = useState<string | null>(null);
  const [period, setPeriod] = useState({ month: new Date().getMonth() + 1, year: new Date().getFullYear() });
  const [financial, setFinancial] = useState({ contracted: 0, billed: 0, paid: 0, pending: 0, overdue: 0, discrepancies: 0 });
  const [financialVisible, setFinancialVisible] = useState(false);

  // Edit state
  const [showEdit, setShowEdit] = useState(false);
  const [editService, setEditService] = useState<ServiceData | null>(null);
  const [editLoading, setEditLoading] = useState(false);

  // Shared form fields
  const [fName, setFName] = useState("");
  const [fCategory, setFCategory] = useState("");
  const [fFixedTerm, setFFixedTerm] = useState(false);
  const [fClient, setFClient] = useState("");
  const [fMonths, setFMonths] = useState("");
  const [fMonthlyValue, setFMonthlyValue] = useState("");
  const [fStartDate, setFStartDate] = useState("");
  const [fMetaAds, setFMetaAds] = useState(false);
  const [fGoogleAds, setFGoogleAds] = useState(false);
  const [fDeliveriesPerWeek, setFDeliveriesPerWeek] = useState("");
  const [fDeliveryTypes, setFDeliveryTypes] = useState<string[]>([]);
  const [fFreelancerType, setFFreelancerType] = useState("LANDING_PAGE");
  const [fFreelancerCustom, setFFreelancerCustom] = useState("");
  const [fTotalValue, setFTotalValue] = useState("");
  const [fPaymentMethod, setFPaymentMethod] = useState("A_VISTA");
  const [fInstallments, setFInstallments] = useState("");
  const [fStatus, setFStatus] = useState("IN_PROGRESS");
  const [fDataPrimeiraParcela, setFDataPrimeiraParcela] = useState("");

  const fetchServices = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const data = await apiJson("/api/services");
      setError("");
      setServices(data.services || []);
      setFinancialVisible(Boolean(data.financialVisible));
      if (data.asaasSummary) setFinancial(data.asaasSummary);
      if (data.period) setPeriod(data.period);
    } catch (error) { setError(error instanceof Error ? error.message : "Não foi possível carregar os serviços."); }
    finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  const fetchClients = useCallback(async () => {
    const res = await fetch("/api/clients?view=lookup");
    if (!res.ok) return;
    const data = await res.json();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    setClients(data.map((c: any) => ({ id: c.id, name: c.name })));
  }, []);

  useEffect(() => {
    fetchServices();
    fetchClients();
    const timer = window.setInterval(() => fetchServices(true), 30_000);
    return () => window.clearInterval(timer);
  }, [fetchServices, fetchClients]);

  function resetForm() {
    setFCategory(""); setFFixedTerm(false); setError("");
    setFName(""); setFClient(""); setFMonths(""); setFMonthlyValue("");
    setFStartDate(""); setFMetaAds(false); setFGoogleAds(false);
    setFDeliveriesPerWeek(""); setFDeliveryTypes([]);
    setFFreelancerType("LANDING_PAGE"); setFFreelancerCustom("");
    setFTotalValue(""); setFPaymentMethod("A_VISTA"); setFInstallments("");
    setFStatus("IN_PROGRESS"); setFDataPrimeiraParcela("");
  }

  function openEdit(s: ServiceData) {
    setFCategory(serviceCategory(s)); setError("");
    setFFixedTerm(Boolean(s.fixedTerm));
    setEditService(s);
    setFName(s.name || "");
    setFClient(s.clientId);
    setFMonths(s.contractMonths ? String(s.contractMonths) : "");
    setFMonthlyValue(s.monthlyValue != null ? String(s.monthlyValue) : "");
    setFStartDate(s.startDate ? s.startDate.slice(0, 10) : "");
    setFMetaAds(s.metaAds);
    setFGoogleAds(s.googleAds);
    setFDeliveriesPerWeek(s.deliveriesPerWeek ? String(s.deliveriesPerWeek) : "");
    setFDeliveryTypes(s.deliveryTypes || []);
    setFFreelancerType(s.freelancerType || "LANDING_PAGE");
    setFFreelancerCustom(s.freelancerTypeCustom || "");
    setFTotalValue(s.totalValue != null ? String(s.totalValue) : "");
    setFPaymentMethod(s.paymentMethod || "A_VISTA");
    setFInstallments(s.installments ? String(s.installments) : "");
    setFStatus(s.status);
    setFDataPrimeiraParcela(s.dataPrimeiraParcela ? s.dataPrimeiraParcela.slice(0, 10) : "");
    setShowEdit(true);
  }

  async function handleCreate() {
    if (!fClient) return;
    setCreateLoading(true);
    try {
      const body: Record<string, unknown> = { type: createType, clientId: fClient, ...(isNavy ? { category: fCategory || null, fixedTerm: fFixedTerm } : {}) };

      if (createType === "RECURRING") {
        if (!fName.trim()) return;
        Object.assign(body, {
          name: fName, contractMonths: fMonths, monthlyValue: fMonthlyValue,
          startDate: fStartDate || null, metaAds: fMetaAds, googleAds: fGoogleAds,
          deliveriesPerWeek: fDeliveriesPerWeek, deliveryTypes: fDeliveryTypes,
        });
      } else {
        Object.assign(body, {
          freelancerType: fFreelancerType,
          freelancerTypeCustom: fFreelancerType === "OUTRO" ? fFreelancerCustom : null,
          totalValue: fTotalValue, paymentMethod: fPaymentMethod,
          installments: fPaymentMethod === "PARCELADO" ? fInstallments : null,
          status: fStatus,
          dataPrimeiraParcela: fDataPrimeiraParcela || null,
        });
      }

      if (!financeEditable) for (const key of ["monthlyValue", "totalValue", "paymentMethod", "installments", "dataPrimeiraParcela"]) delete body[key];
      await apiJson("/api/services", "POST", body);

      resetForm();
      setShowCreate(false);
      fetchServices();
    } catch (error) { setError(error instanceof Error ? error.message : "Não foi possível criar o serviço."); }
    finally {
      setCreateLoading(false);
    }
  }

  async function handleEdit() {
    if (!editService) return;
    setEditLoading(true);
    try {
      const body: Record<string, unknown> = {};
      if (isNavy) { body.category = fCategory || null; body.fixedTerm = fFixedTerm; }

      if (editService.type === "RECURRING") {
        Object.assign(body, {
          name: fName, contractMonths: fMonths, monthlyValue: fMonthlyValue,
          startDate: fStartDate || null, metaAds: fMetaAds, googleAds: fGoogleAds,
          deliveriesPerWeek: fDeliveriesPerWeek, deliveryTypes: fDeliveryTypes,
          status: fStatus,
        });
      } else {
        Object.assign(body, {
          freelancerType: fFreelancerType,
          freelancerTypeCustom: fFreelancerType === "OUTRO" ? fFreelancerCustom : null,
          totalValue: fTotalValue, paymentMethod: fPaymentMethod,
          installments: fPaymentMethod === "PARCELADO" ? fInstallments : null,
          status: fStatus,
          dataPrimeiraParcela: fDataPrimeiraParcela || null,
        });
      }

      if (!financeEditable) for (const key of ["monthlyValue", "totalValue", "paymentMethod", "installments", "dataPrimeiraParcela"]) delete body[key];
      await apiJson(`/api/services/${editService.id}`, "PATCH", body);

      setShowEdit(false);
      setEditService(null);
      await fetchServices(true);
    } catch (error) { setError(error instanceof Error ? error.message : "Não foi possível salvar o serviço."); }
    finally {
      setEditLoading(false);
    }
  }

  async function quickEdit(service: ServiceData, changes: Record<string, unknown>) {
    const result = await apiJson(`/api/services/${service.id}`, "PATCH", changes);
    setServices(previous => previous.map(item => item.id === service.id ? { ...item, ...result } : item));
    await fetchServices(true);
  }

  async function handleDelete(id: string) {
    setDeleteLoading(id);
    try {
      await fetch(`/api/services/${id}`, { method: "DELETE" });
      fetchServices();
    } finally {
      setDeleteLoading(null);
    }
  }

  function toggleDeliveryType(type: string) {
    setFDeliveryTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    );
  }

  const filtered = services.filter((s) => s.type === activeTab);

  const recurringServices = services.filter((s) => s.type === "RECURRING" && s.status === "IN_PROGRESS");

  // Shared form component
  function renderServiceForm(type: "RECURRING" | "FREELANCER", isEdit: boolean) {
    const statusOptions = type === "RECURRING" ? STATUS_OPTIONS_RECURRING : STATUS_OPTIONS_FREELANCER;

    return (
      <>
        {!isEdit && (
          <SelectField label="Cliente" value={fClient} onChange={setFClient}
            placeholder="Selecione o cliente" options={clients.map((c) => ({ value: c.id, label: c.name }))} />
        )}

        {type === "RECURRING" ? (
          <>
            {isNavy && <label className="block space-y-1.5 text-sm text-gray-700">Categoria do serviço<input list="service-category-options" className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900" maxLength={80} placeholder="Ex.: Totem, Tráfego pago, Social media" value={fCategory} onChange={e => setFCategory(e.target.value)} /><datalist id="service-category-options">{[...new Set([...SERVICE_CATEGORIES, ...services.map(serviceCategory)])].map(category => <option key={category} value={category} />)}</datalist></label>}
            {isNavy && <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={fFixedTerm} onChange={e => setFFixedTerm(e.target.checked)} /> Encerrar o contrato ao fim da duração</label>}
            <Input label="Nome do Servico" value={fName} onChange={(e) => setFName(e.target.value)} placeholder="Ex: Gestao de Redes Sociais" />
            <div className={`grid gap-4 ${financialVisible ? "grid-cols-3" : "grid-cols-2"}`}>
              <Input label="Duracao (meses)" type="number" value={fMonths} onChange={(e) => setFMonths(e.target.value)} placeholder="12" />
              {financialVisible && <Input label="Valor Mensal (R$)" type="number" value={fMonthlyValue} onChange={(e) => setFMonthlyValue(e.target.value)} placeholder="2500.00" />}
              <Input label="Inicio do Contrato" type="date" value={fStartDate} onChange={(e) => setFStartDate(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs text-gray-500 uppercase tracking-wider font-medium mb-2">Trafego Pago</label>
              <div className="flex gap-4">
                <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-600 hover:text-gray-700" onClick={() => setFMetaAds(!fMetaAds)}>
                  {fMetaAds ? <CheckSquare size={16} className="text-accent-dark" /> : <Square size={16} className="text-gray-400" />}
                  Meta Ads
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-600 hover:text-gray-700" onClick={() => setFGoogleAds(!fGoogleAds)}>
                  {fGoogleAds ? <CheckSquare size={16} className="text-accent-dark" /> : <Square size={16} className="text-gray-400" />}
                  Google Ads
                </label>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Input label="Entregas por semana" type="number" value={fDeliveriesPerWeek} onChange={(e) => setFDeliveriesPerWeek(e.target.value)} placeholder="3" />
              <div>
                <label className="block text-xs text-gray-500 uppercase tracking-wider font-medium mb-2">Tipos de Entrega</label>
                <div className="flex flex-wrap gap-2">
                  {DELIVERY_TYPE_OPTIONS.map((dt) => (
                    <button key={dt} type="button" onClick={() => toggleDeliveryType(dt)}
                      className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                        fDeliveryTypes.includes(dt) ? "bg-accent-dark/20 border-accent-dark/30 text-accent" : "bg-gray-100 border-gray-200 text-gray-400 hover:text-gray-500"
                      }`}>
                      {dt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {isEdit && (
              <SelectField label="Status" value={fStatus} onChange={setFStatus} options={statusOptions} />
            )}
          </>
        ) : (
          <>
            <SelectField label="Tipo de Servico" value={fFreelancerType} onChange={setFFreelancerType}
              options={[
                { value: "LANDING_PAGE", label: "Landing Page" },
                { value: "GOOGLE_MEU_NEGOCIO", label: "Google Meu Negocio" },
                { value: "VIDEO", label: "Video" },
                { value: "FOTO", label: "Foto" },
                { value: "OUTRO", label: "Outro" },
              ]} />
            {fFreelancerType === "OUTRO" && (
              <Input label="Especifique o tipo" value={fFreelancerCustom} onChange={(e) => setFFreelancerCustom(e.target.value)} placeholder="Descreva o servico" />
            )}
            {financialVisible && <div className="grid grid-cols-2 gap-4">
              <Input label="Valor Total (R$)" type="number" value={fTotalValue} onChange={(e) => setFTotalValue(e.target.value)} placeholder="1500.00" />
              <SelectField label="Forma de Pagamento" value={fPaymentMethod} onChange={setFPaymentMethod}
                options={[{ value: "A_VISTA", label: "A vista" }, { value: "PARCELADO", label: "Parcelado" }]} />
            </div>}
            {financialVisible && fPaymentMethod === "PARCELADO" && (
              <div className="grid grid-cols-2 gap-4">
                <Input label="Numero de Parcelas" type="number" value={fInstallments} onChange={(e) => setFInstallments(e.target.value)} placeholder="3" />
                <Input label="Data da 1a Parcela" type="date" value={fDataPrimeiraParcela} onChange={(e) => setFDataPrimeiraParcela(e.target.value)} />
              </div>
            )}
            <SelectField label="Status" value={fStatus} onChange={setFStatus} options={statusOptions} />
          </>
        )}
      </>
    );
  }

  return (
    <div className={isNavy ? "navy-services" : undefined}>
      <PageHeader title="Serviços" description={isNavy ? "Contratos, clientes e faturamento por serviço." : "Gerenciamento de serviços recorrentes e avulsos."}>
        {financialVisible && <Link href="/financeiro" className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-600 transition-colors hover:border-accent hover:text-accent">
          <ReceiptText size={16} /> Cobranças Asaas
        </Link>}
        <button disabled={!editable} onClick={() => { resetForm(); setShowCreate(true); }}
          className="flex items-center gap-2 px-4 py-2 text-sm bg-accent hover:bg-accent-dark text-white rounded-lg transition-colors">
          <Plus size={16} /> Novo Servico
        </button>
      </PageHeader>
      <ErrorNotice error={showCreate || showEdit ? "" : error} />

      {/* Summary cards */}
      {financialVisible && activeTab !== "PORTFOLIO" && <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-2">
            <DollarSign size={16} className="text-emerald-600" />
            <span className="text-xs text-gray-500">MRR contratado</span>
          </div>
          <p className="text-2xl font-bold text-gray-800">{currency(financial.contracted)}</p>
          <p className="text-xs text-gray-400 mt-1">{recurringServices.length} contratos ativos</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-2">
            <ReceiptText size={16} className="text-blue-600" />
            <span className="text-xs text-gray-500">Cobrado no Asaas</span>
          </div>
          <p className="text-2xl font-bold text-blue-600">{currency(financial.billed)}</p>
          <p className={`text-xs mt-1 ${financial.discrepancies ? "text-orange-600" : "text-gray-400"}`}>{financial.discrepancies ? `${financial.discrepancies} cliente(s) com divergência` : `Competência ${String(period.month).padStart(2, "0")}/${period.year}`}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-2">
            <CircleCheckBig size={16} className="text-emerald-600" />
            <span className="text-xs text-gray-500">Recebido no Asaas</span>
          </div>
          <p className="text-2xl font-bold text-emerald-600">{currency(financial.paid)}</p>
          <p className="text-xs text-gray-400 mt-1">Pagamento confirmado</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-2"><Clock3 size={16} className="text-amber-600" /><span className="text-xs text-gray-500">A receber</span></div>
          <p className="text-2xl font-bold text-amber-600">{currency(financial.pending)}</p>
          <p className="text-xs text-gray-400 mt-1">Aguardando pagamento</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-2"><TriangleAlert size={16} className="text-red-600" /><span className="text-xs text-gray-500">Inadimplente</span></div>
          <p className="text-2xl font-bold text-red-600">{currency(financial.overdue)}</p>
          <p className="text-xs text-gray-400 mt-1">Cobranças vencidas</p>
        </div>
      </div>}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 mb-6 bg-gray-50 border border-gray-200 rounded-xl p-1 w-fit">
        {isNavy && <button onClick={() => setActiveTab("PORTFOLIO")} aria-pressed={activeTab === "PORTFOLIO"} className={`px-4 py-2 rounded-lg text-sm ${activeTab === "PORTFOLIO" ? "bg-accent/20 text-accent" : "text-gray-500 hover:text-gray-600"}`}>Por serviço</button>}
        <button onClick={() => setActiveTab("RECURRING")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm transition-colors ${activeTab === "RECURRING" ? "bg-accent/20 text-accent" : "text-gray-500 hover:text-gray-600"}`}>
          <Repeat size={14} /> Recorrentes
        </button>
        <button onClick={() => setActiveTab("FREELANCER")}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm transition-colors ${activeTab === "FREELANCER" ? "bg-accent/20 text-accent" : "text-gray-500 hover:text-gray-600"}`}>
          <Briefcase size={14} /> Freelancer / Avulso
        </button>
      </div>

      {/* List */}
      {loading ? (
        <BrandLoading label="Carregando serviços…"><div className="flex items-center justify-center py-20">
          <Loader2 size={24} className="animate-spin text-accent-dark" />
        </div></BrandLoading>
      ) : activeTab === "PORTFOLIO" ? <ServicePortfolio services={services} clients={clients} financialVisible={financialVisible} editable={editable} quickAllowed={financeEditable && !!user && canEdit(user, "clientes")} onEdit={openEdit} onSaved={async () => { await Promise.all([fetchServices(true), fetchClients()]); }} /> : filtered.length === 0 ? (
        <div className="text-center py-20 text-gray-400 text-sm">
          Nenhum servico {activeTab === "RECURRING" ? "recorrente" : "avulso"} cadastrado.
        </div>
      ) : activeTab === "RECURRING" ? (
        <div className="bg-white border border-gray-200 rounded-xl overflow-x-auto">
          <table className="w-full min-w-[1000px]">
            <thead>
              <tr className="border-b border-gray-200">
                <th className="text-left text-xs text-gray-400 font-medium px-5 py-3 uppercase tracking-wider">Servico</th>
                <th className="text-left text-xs text-gray-400 font-medium px-5 py-3 uppercase tracking-wider">Cliente</th>
                {financialVisible && <th className="text-left text-xs text-gray-400 font-medium px-5 py-3 uppercase tracking-wider">Valor contratado</th>}
                <th className="text-left text-xs text-gray-400 font-medium px-5 py-3 uppercase tracking-wider">Duracao</th>
                <th className="text-left text-xs text-gray-400 font-medium px-5 py-3 uppercase tracking-wider">Status</th>
                {financialVisible && <th className="text-left text-xs text-gray-400 font-medium px-5 py-3 uppercase tracking-wider">Asaas · mês</th>}
                <th className="text-left text-xs text-gray-400 font-medium px-5 py-3 uppercase tracking-wider">Ads</th>
                <th className="text-right text-xs text-gray-400 font-medium px-5 py-3 uppercase tracking-wider"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => (
                <tr key={s.id} className="border-b border-gray-200 hover:bg-gray-50">
                  <td className="px-5 py-3.5 text-sm text-gray-700"><InlineField label={`Nome do serviço — ${s.client.name}`} value={s.name || ""} display={s.name || "Sem nome"} editable={editable} maxLength={200} required onSave={name => quickEdit(s, { name })} /></td>
                  <td className="px-5 py-3.5 text-sm text-gray-600"><InlineField label={`Cliente do serviço — ${s.name || s.client.name}`} type="select" value={s.clientId} display={<ClientIdentity client={s.client} />} editable={editable} options={clients.map(c => ({ value:c.id,label:c.name }))} required onSave={clientId => quickEdit(s, { clientId })} /></td>
                  {financialVisible && <td className="px-5 py-3.5 text-sm text-emerald-600">
                    <InlineField label={`Valor mensal (R$) — ${s.client.name}`} type="number" value={String(s.monthlyValue ?? "")} display={s.monthlyValue != null ? `R$ ${s.monthlyValue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : "—"} editable={financeEditable} min={0} required onSave={monthlyValue => quickEdit(s, { monthlyValue: Number(monthlyValue) })} />
                  </td>}
                  <td className="px-5 py-3.5 text-sm text-gray-500"><InlineField label={`Duração em meses — ${s.client.name}`} type="number" value={String(s.contractMonths ?? "")} display={s.contractMonths ? `${s.contractMonths} meses` : "—"} editable={editable} min={1} max={1200} onSave={contractMonths => quickEdit(s, { contractMonths: contractMonths ? Number(contractMonths) : null })} /></td>
                  <td className="px-5 py-3.5">
                    <InlineField label={`Status do serviço — ${s.client.name}`} type="select" value={s.status} display={<span className={`text-xs px-2 py-0.5 rounded-full ${statusColors[s.status] || ""}`}>{statusLabels[s.status] || s.status}</span>} editable={editable} options={STATUS_OPTIONS_RECURRING} onSave={status => quickEdit(s, { status })} />
                  </td>
                  {financialVisible && <td className="px-5 py-3.5"><AsaasStatus service={s} /></td>}
                  <td className="px-5 py-3.5">
                    <InlineField label={`Canais de anúncio — ${s.client.name}`} type="select" value={s.metaAds && s.googleAds ? "both" : s.metaAds ? "meta" : s.googleAds ? "google" : ""} display={[s.metaAds ? "Meta" : "", s.googleAds ? "Google" : ""].filter(Boolean).join(" · ") || "—"} editable={editable} options={[{value:"",label:"Sem anúncios"},{value:"meta",label:"Meta"},{value:"google",label:"Google"},{value:"both",label:"Meta e Google"}]} onSave={value => quickEdit(s, { metaAds: value === "meta" || value === "both", googleAds: value === "google" || value === "both" })} />
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openEdit(s)}
                        className="p-1.5 rounded-lg hover:bg-accent-dark/10 text-gray-400 hover:text-accent transition-colors">
                        <Pencil size={14} />
                      </button>
                      <button onClick={() => setDeleteServiceId(s.id)} disabled={deleteLoading === s.id}
                        className="p-1.5 rounded-lg hover:bg-red-500/10 text-gray-400 hover:text-red-600 transition-colors">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((s) => (
            <div key={s.id} className="bg-white border border-gray-200 rounded-xl p-5 hover:border-gray-300 transition-colors">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <h3 className="text-sm font-medium text-gray-700">
                    {s.freelancerType === "OUTRO"
                      ? s.freelancerTypeCustom || "Outro"
                      : freelancerTypeLabels[s.freelancerType || ""] || s.freelancerType}
                  </h3>
                  <p className="text-xs text-gray-400 mt-0.5"><ClientIdentity client={s.client} /></p>
                </div>
                <span className={`text-xs px-2 py-0.5 rounded-full ${statusColors[s.status]}`}>
                  {statusLabels[s.status]}
                </span>
              </div>
              {financialVisible && <p className="text-xl font-bold text-accent-dark mb-2">
                {s.totalValue ? `R$ ${s.totalValue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : "-"}
              </p>}
              <div className="flex items-center justify-between">
                {financialVisible && <p className="text-xs text-gray-400">
                  {s.paymentMethod === "A_VISTA" ? "A vista" : `Parcelado ${s.installments || "?"}x`}
                </p>}
                <div className="flex items-center gap-1">
                  <button onClick={() => openEdit(s)}
                    className="p-1.5 rounded-lg hover:bg-accent-dark/10 text-gray-400 hover:text-accent transition-colors">
                    <Pencil size={14} />
                  </button>
                  <button onClick={() => setDeleteServiceId(s.id)} disabled={deleteLoading === s.id}
                    className="p-1.5 rounded-lg hover:bg-red-500/10 text-gray-400 hover:text-red-600 transition-colors">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              {financialVisible && <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-3">
                <AsaasStatus service={s} />
                {s.asaas?.invoiceUrl && <a href={s.asaas.invoiceUrl} target="_blank" rel="noreferrer" title="Abrir cobrança no Asaas" className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-accent"><ExternalLink size={14} /></a>}
              </div>}
            </div>
          ))}
        </div>
      )}

      {/* Create Modal */}
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Novo Servico" size="lg">
        <div className="space-y-5">
          <div className="flex gap-1 bg-gray-50 border border-gray-200 rounded-xl p-1">
            <button onClick={() => setActiveTab("RECURRING")}
              className={`flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm transition-colors ${createType === "RECURRING" ? "bg-accent/20 text-accent" : "text-gray-500 hover:text-gray-600"}`}>
              <Repeat size={14} /> Recorrente
            </button>
            <button onClick={() => setActiveTab("FREELANCER")}
              className={`flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm transition-colors ${activeTab === "FREELANCER" ? "bg-accent/20 text-accent" : "text-gray-500 hover:text-gray-600"}`}>
              <Briefcase size={14} /> Freelancer / Avulso
            </button>
          </div>

          {renderServiceForm(createType, false)}
          <ErrorNotice error={error} />

          <div className="flex justify-end gap-3 pt-2 border-t border-gray-200">
            <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm text-gray-500 bg-gray-100 hover:bg-gray-200 rounded-lg">Cancelar</button>
            <button onClick={handleCreate} disabled={createLoading || !fClient || (createType === "RECURRING" && !fName.trim())}
              className="px-6 py-2 text-sm bg-accent hover:bg-accent-dark disabled:opacity-50 text-white font-medium rounded-lg">
              {createLoading ? "Criando..." : "Criar Servico"}
            </button>
          </div>
        </div>
      </Modal>

      {/* Edit Modal */}
      <Modal open={showEdit} onClose={() => { setShowEdit(false); setEditService(null); }}
        title={`Editar Servico${editService ? ` - ${editService.name || editService.freelancerType}` : ""}`} size="lg">
        <div className="space-y-5">
          {editService && renderServiceForm(editService.type, true)}
          <ErrorNotice error={error} />

          <div className="flex justify-end gap-3 pt-2 border-t border-gray-200">
            <button onClick={() => { setShowEdit(false); setEditService(null); }}
              className="px-4 py-2 text-sm text-gray-500 bg-gray-100 hover:bg-gray-200 rounded-lg">Cancelar</button>
            <button onClick={handleEdit} disabled={editLoading}
              className="px-6 py-2 text-sm bg-accent hover:bg-accent-dark disabled:opacity-50 text-white font-medium rounded-lg">
              {editLoading ? "Salvando..." : "Salvar Alteracoes"}
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteServiceId}
        title="Excluir Serviço"
        message="Tem certeza que deseja excluir este serviço? Esta ação é irreversível."
        confirmLabel="Sim, excluir"
        cancelLabel="Cancelar"
        onConfirm={() => { const id = deleteServiceId!; setDeleteServiceId(null); handleDelete(id); }}
        onCancel={() => setDeleteServiceId(null)}
      />
    </div>
  );
}
