import type { Prisma } from "@prisma/client";
import { calendarDate } from "./card-invoices";
import { getTodayKey } from "./dates";
import { moneyInput } from "./finance-money";
import { contractMonthsInput, contractRenewal, serviceCategoryInput } from "./service-contracts";
import { canEdit } from "./permissions";
import type { AuthUser } from "@/types/auth";

export function quickServiceAllowed(auth: AuthUser, brand: string) {
  return brand === "hadar" && ["servicos", "clientes", "financeiro"].every(key => canEdit(auth, key as "servicos" | "clientes" | "financeiro"));
}

export function quickServiceInput(body: Record<string, unknown>) {
  if (body.type !== "RECURRING" || body.clientId) throw new Error("Escolha um cliente existente ou use o cadastro rápido de um contrato recorrente.");
  if (typeof body.quickClientName !== "string" || !body.quickClientName.trim() || body.quickClientName.trim().length > 200) throw new Error("Informe o nome do cliente (até 200 caracteres).");
  const clientName = body.quickClientName.trim().replace(/\s+/g, " ");
  const category = serviceCategoryInput(body.category);
  if (!category) throw new Error("Informe o serviço, por exemplo Totem.");
  const contractMonths = contractMonthsInput(body.contractMonths);
  if (!contractMonths) throw new Error("Informe a quantidade de meses do contrato.");
  const startDate = new Date(`${calendarDate(body.startDate || getTodayKey())}T00:00:00.000Z`);
  if (typeof body.creationId !== "string" || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(body.creationId)) throw new Error("Reabra o cadastro e tente novamente.");
  const name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : category;
  if (name.length > 200) throw new Error("Informe um nome de serviço de até 200 caracteres.");
  return { clientName, data: { id: `manual_${body.creationId}`, type: "RECURRING" as const, fixedTerm: true, name, category, contractMonths, monthlyValue: moneyInput(body.monthlyValue), startDate, nextRenewal: contractRenewal(startDate, contractMonths) } };
}

/** One atomic registration, without onboarding, Asaas charges or other client automations. */
export async function registerQuickService(tx: Prisma.TransactionClient, input: ReturnType<typeof quickServiceInput>) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"quick-service:" + input.clientName.toLocaleLowerCase("pt-BR")}))`;
  const include = { client: { select: { id: true, name: true } } } as const;
  const existing = await tx.service.findUnique({ where: { id: input.data.id }, include });
  if (existing) {
    if (existing.client.name.toLocaleLowerCase("pt-BR") !== input.clientName.toLocaleLowerCase("pt-BR") || existing.category !== input.data.category || existing.monthlyValue !== input.data.monthlyValue || existing.contractMonths !== input.data.contractMonths || existing.startDate?.getTime() !== input.data.startDate.getTime()) throw new Error("Este cadastro já foi salvo. Atualize a lista e edite o contrato existente.");
    return existing;
  }
  const matches = await tx.client.findMany({ where: { name: { equals: input.clientName, mode: "insensitive" } }, select: { id: true }, take: 2 });
  if (matches.length > 1) throw new Error("Há mais de um cliente com esse nome. Selecione o cliente existente.");
  const client = matches[0] || await tx.client.create({ data: { name: input.clientName, status: "ACTIVE" }, select: { id: true } });
  return tx.service.create({ data: { ...input.data, clientId: client.id }, include });
}
