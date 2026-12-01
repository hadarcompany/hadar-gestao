import { prisma } from "@/lib/prisma";
import { canView } from "@/lib/permissions";
import type { AuthUser } from "@/types/auth";
export async function clientReleased(client: { id: string; name: string; status: string }) {
  if (client.status !== "ACTIVE") return;
  const users = await prisma.user.findMany({ select: { id: true, name: true, email: true, role: true, permissions: true } });
  const recipients = users.filter(user => canView({ ...user, image: null } as AuthUser, "clientes"));
  if (recipients.length) await prisma.notification.createMany({ data: recipients.map(user => ({ userId: user.id, clientId: client.id, type: "TASK_UPDATE" as const, title: `Cliente liberado para trabalho: ${client.name}`, dedupeKey: `client-released:${client.id}:${user.id}` })), skipDuplicates: true });
  const setting = await prisma.workflowSetting.findUnique({ where: { key: "asaas-customer-auto-sync" } });
  if ((setting?.value as { enabled?: boolean })?.enabled) await prisma.workflowSetting.upsert({ where: { key: `asaas-customer-pending:${client.id}` }, create: { key: `asaas-customer-pending:${client.id}`, value: { state: "PENDING", clientId: client.id } }, update: {} });
}
export async function processCustomerQueue() {
  const entries = await prisma.workflowSetting.findMany({ where: { key: { startsWith: "asaas-customer-pending:" }, value: { path: ["state"], equals: "PENDING" } }, orderBy: { updatedAt: "asc" }, take: 1 });
  const { syncAsaasCustomer } = await import("./asaas-customer");
  for (const entry of entries) {
    const clientId = (entry.value as { clientId: string }).clientId;
    try { const asaasCustomerId = await syncAsaasCustomer(clientId); await prisma.workflowSetting.update({ where: { key: entry.key }, data: { value: { state: "DONE", clientId, asaasCustomerId } } }); }
    catch { await prisma.workflowSetting.update({ where: { key: entry.key }, data: { value: { state: "ERROR", clientId, message: "Confira CPF/CNPJ, duplicidades e a configuração do Asaas no cadastro do cliente." } } }); }
  }
}
