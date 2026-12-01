import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { requestAsaasWithConfig, AsaasApiError, type AsaasCustomer } from "@/lib/asaas";
import { getAsaasRuntimeConfig } from "@/lib/asaas-integration-server";
const digits = (value: string | null | undefined) => (value || "").replace(/\D/g, "");
export function selectCustomer(client: { id: string; cpfCnpj: string | null; email: string | null }, customers: AsaasCustomer[]) {
  const exact = customers.filter(c => c.externalReference === client.id);
  if (exact.length > 1) throw new Error("Há mais de um cadastro com este identificador no Asaas. Confira os vínculos manualmente.");
  if (exact[0]) {
    if (client.cpfCnpj && exact[0].cpfCnpj && digits(client.cpfCnpj) !== digits(exact[0].cpfCnpj)) throw new Error("O identificador no Asaas aponta para outro CPF/CNPJ. Confira o cadastro.");
    return exact[0];
  }
  const matches = customers.filter(c => client.cpfCnpj ? digits(c.cpfCnpj) === digits(client.cpfCnpj) : !!client.email && c.email?.trim().toLowerCase() === client.email.trim().toLowerCase());
  if (matches.length > 1) throw new Error("Mais de um cliente corresponde aos dados no Asaas. Confira os cadastros antes de vincular.");
  if (matches[0]?.externalReference && matches[0].externalReference !== client.id) throw new Error("O cadastro do Asaas já possui outro identificador. Confira o vínculo manualmente.");
  return matches[0] || null;
}
export async function syncAsaasCustomer(clientId: string) {
  const config = await getAsaasRuntimeConfig();
  const request = <T>(path: string, init?: RequestInit) => requestAsaasWithConfig<T>(config, path, init);
  const key = `asaas-customer-lease:${clientId}`, token = randomUUID();
  let claim: { client: { id: string; name: string; email: string | null; phone: string | null; cpfCnpj: string | null }; uncertain: boolean } | null = null;
  // Only claim/update the lease inside short transactions. Network calls must
  // never reserve the app's database connection while Asaas is responding.
  for (let attempt = 0; attempt < 25; attempt++) {
    const result = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"asaas-customer:" + clientId}))`;
      const client = await tx.client.findUniqueOrThrow({ where: { id: clientId }, select: { id: true, name: true, email: true, phone: true, cpfCnpj: true, asaasCustomerId: true } });
      if (client.asaasCustomerId) return { linked: client.asaasCustomerId };
      const previous = await tx.workflowSetting.findUnique({ where: { key } });
      const lease = previous?.value as { phase?: string; expiresAt?: number; uncertain?: boolean } | undefined;
      if (lease?.expiresAt && lease.expiresAt > Date.now() && ["SEARCHING", "CREATING"].includes(lease.phase || "")) return { busy: true };
      const uncertain = lease?.uncertain === true || ["CREATING", "UNCERTAIN"].includes(lease?.phase || "");
      const value = { token, phase: "SEARCHING", expiresAt: Date.now() + 120000, uncertain };
      await tx.workflowSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
      return { client, uncertain };
    });
    if ("linked" in result) return result.linked!;
    if ("client" in result) { claim = { client: result.client!, uncertain: result.uncertain! }; break; }
    await new Promise(resolve => setTimeout(resolve, 750));
  }
  if (!claim) throw new Error("O cadastro no Asaas está em andamento. Aguarde um momento e tente novamente.");
  let creationStarted = false;
  try {
    const client = claim.client;
    const byReference = await request<{ data: AsaasCustomer[] }>(`/customers?externalReference=${encodeURIComponent(client.id)}&limit=100`);
    let existing = selectCustomer(client, byReference.data);
    if (!existing && (client.cpfCnpj || client.email)) {
      const query = client.cpfCnpj ? `cpfCnpj=${digits(client.cpfCnpj)}` : `email=${encodeURIComponent(client.email!)}`;
      const result = await request<{ data: AsaasCustomer[] }>(`/customers?${query}&limit=100`);
      existing = selectCustomer(client, result.data);
    }
    if (!existing && claim.uncertain) throw new Error("O Asaas ainda não confirmou o cadastro anterior. Confira a lista de clientes no Asaas antes de tentar criar novamente.");
    if (!existing && ![11, 14].includes(digits(client.cpfCnpj).length)) throw new Error("Informe o CPF/CNPJ do cliente para cadastrá-lo no Asaas.");
    if (!existing) {
      const owned = await prisma.$transaction(async tx => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"asaas-customer:" + clientId}))`;
        const lease = await tx.workflowSetting.findUniqueOrThrow({where:{key}});
        if ((lease.value as {token?:string}).token !== token) return false;
        await tx.workflowSetting.update({where:{key},data:{value:{token,phase:"CREATING",expiresAt:Date.now()+60000}}});
        return true;
      });
      if (!owned) throw new Error("A solicitação foi assumida por outra execução. Atualize e confira o cadastro.");
      creationStarted = true;
    }
    const customer = existing || await request<AsaasCustomer>("/customers", { method: "POST", body: JSON.stringify({ name: client.name, cpfCnpj: digits(client.cpfCnpj), email: client.email || undefined, mobilePhone: digits(client.phone) || undefined, externalReference: client.id }) });
    if (!customer.id || typeof customer.id !== "string") throw new Error("O Asaas não confirmou o identificador do cadastro. Confira antes de repetir.");
    return await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"asaas-customer:" + clientId}))`;
      const lease = await tx.workflowSetting.findUniqueOrThrow({ where: { key } });
      if ((lease.value as { token?: string }).token !== token) throw new Error("Confira o cadastro no Asaas antes de repetir esta operação.");
      const linked = await tx.client.findUnique({ where: { asaasCustomerId: customer.id }, select: { id: true } });
      if (linked && linked.id !== client.id) throw new Error("Este cadastro do Asaas já está vinculado a outro cliente.");
      const current = await tx.client.findUniqueOrThrow({ where: { id: client.id }, select: { asaasCustomerId: true } });
      if (current.asaasCustomerId && current.asaasCustomerId !== customer.id) throw new Error("O vínculo do cliente mudou durante esta solicitação. Confira os cadastros.");
      await tx.client.update({ where: { id: client.id }, data: { asaasCustomerId: customer.id } });
      await tx.workflowSetting.update({ where: { key }, data: { value: { token, phase: "DONE", customerId: customer.id, expiresAt: 0 } } });
      return customer.id;
    });
  } catch (error) {
    const rejected = error instanceof AsaasApiError && [400,401,403,404,422].includes(error.status);
    await prisma.workflowSetting.updateMany({ where: { key, value: { path: ["token"], equals: token } }, data: { value: { token, phase: (creationStarted && !rejected) || claim.uncertain ? "UNCERTAIN" : "FAILED", expiresAt: 0 } } }).catch(() => {});
    throw error;
  }
}
