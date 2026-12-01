import { prisma } from "@/lib/prisma";
import { asaasRequest, createAsaasCustomer, type AsaasCustomer } from "@/lib/asaas";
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
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"asaas-customer:" + clientId}))`;
    const client = await tx.client.findUniqueOrThrow({ where: { id: clientId }, select: { id: true, name: true, email: true, phone: true, cpfCnpj: true, asaasCustomerId: true } });
    if (client.asaasCustomerId) return client.asaasCustomerId;
    const byReference = await asaasRequest<{ data: AsaasCustomer[] }>(`/customers?externalReference=${encodeURIComponent(client.id)}&limit=100`);
    let existing = selectCustomer(client, byReference.data);
    if (!existing && (client.cpfCnpj || client.email)) {
      const query = client.cpfCnpj ? `cpfCnpj=${digits(client.cpfCnpj)}` : `email=${encodeURIComponent(client.email!)}`;
      const result = await asaasRequest<{ data: AsaasCustomer[] }>(`/customers?${query}&limit=100`);
      existing = selectCustomer(client, result.data);
    }
    if (!existing && ![11, 14].includes(digits(client.cpfCnpj).length)) throw new Error("Informe o CPF/CNPJ do cliente para cadastrá-lo no Asaas.");
    const customer = existing || await createAsaasCustomer({ ...client, cpfCnpj: client.cpfCnpj!, externalReference: client.id });
    const linked = await tx.client.findUnique({ where: { asaasCustomerId: customer.id }, select: { id: true } });
    if (linked && linked.id !== client.id) throw new Error("Este cadastro do Asaas já está vinculado a outro cliente.");
    await tx.client.update({ where: { id: client.id }, data: { asaasCustomerId: customer.id } });
    return customer.id;
  }, { timeout: 90000, maxWait: 10000 });
}
