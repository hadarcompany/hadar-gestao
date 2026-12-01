"use client";
import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/auth-context";
import { Modal } from "@/components/ui/modal";
import { apiJson, buttonClass, primaryClass, ErrorNotice } from "@/components/workflows/controls";
export function AsaasSyncControl() {
 const {user}=useAuth(); const [open,setOpen]=useState(false),[enabled,setEnabled]=useState(false),[configured,setConfigured]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useEffect(()=>{if(open)apiJson("/api/clients/asaas-settings").then(d=>{setEnabled(d.enabled);setConfigured(d.configured);}).catch(e=>setError(e.message));},[open]);
 if(user?.role!=="ADMIN")return null;
 return <><button className={buttonClass} onClick={()=>setOpen(true)}>Sincronização Asaas</button><Modal open={open} onClose={()=>setOpen(false)} title="Cadastro de clientes no Asaas"><div className="space-y-4"><ErrorNotice error={error}/><p className="text-sm leading-relaxed text-gray-600">Ao liberar um cliente para trabalho, o sistema pode localizar ou criar o cadastro no Asaas desta agência. Não gera cobranças e preserva os cadastros já vinculados.</p><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} disabled={!configured} onChange={e=>setEnabled(e.target.checked)}/>Sincronizar novos clientes ativos automaticamente</label><p className="text-xs leading-relaxed text-gray-500">Informe CPF/CNPJ no cadastro. Se houver dados incompletos ou correspondência ambígua, confira o cliente e use “Localizar ou cadastrar no Asaas”. Clientes antigos não são enviados em lote.</p>{!configured&&<p className="text-sm text-amber-800">Configure a integração do Asaas desta agência primeiro.</p>}<button className={primaryClass} disabled={busy} onClick={async()=>{setBusy(true);setError("");try{await apiJson("/api/clients/asaas-settings","POST",{enabled});setOpen(false);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}>{busy?"Salvando…":"Salvar configuração"}</button></div></Modal></>;
}
