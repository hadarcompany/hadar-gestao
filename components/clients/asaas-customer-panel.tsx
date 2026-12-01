"use client";
import { useState } from "react";
import { useAuth } from "@/contexts/auth-context";
import { apiJson, buttonClass, fieldClass, ErrorNotice, Field } from "@/components/workflows/controls";
export function AsaasCustomerPanel({ client, onUpdated }: { client: { id: string; cpfCnpj?: string | null; asaasCustomerId?: string | null }; onUpdated: () => void }) {
  const { user } = useAuth();
  const [cpf, setCpf] = useState(client.cpfCnpj || ""), [linked, setLinked] = useState(client.asaasCustomerId || ""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  if (user?.role !== "ADMIN" && (user?.permissions?.financeiro !== "edit" || user?.permissions?.clientes !== "edit")) return null;
  return <section className="space-y-3 rounded-lg border border-gray-200 p-4"><h3 className="font-semibold">Cadastro no Asaas</h3><ErrorNotice error={error} />{linked ? <p className="text-sm text-emerald-700">Cliente vinculado · {linked}</p> : <><p className="text-sm leading-relaxed text-gray-500">Localiza o cliente existente antes de criar um cadastro. Esta ação não gera cobranças.</p><Field label="CPF/CNPJ"><input className={fieldClass} inputMode="numeric" value={cpf} maxLength={18} onChange={e => setCpf(e.target.value)} /></Field><button className={buttonClass} disabled={busy} onClick={async () => { setBusy(true); setError(""); try { await apiJson(`/api/clients/${client.id}`, "PATCH", { cpfCnpj: cpf.replace(/\D/g, "") || null }); const data = await apiJson(`/api/clients/${client.id}/asaas-customer`, "POST", {}); setLinked(data.asaasCustomerId); onUpdated(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>{busy ? "Localizando cadastro…" : "Localizar ou cadastrar no Asaas"}</button></>}</section>;
}
