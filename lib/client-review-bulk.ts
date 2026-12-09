import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { REVIEW_STATUSES } from "./client-operations";

export function parseBulkReview(body: unknown) {
  const input = body as { clients?: { id: string; version: number }[]; reviewStatus?: string } | null;
  if (!input || !Array.isArray(input.clients) || !input.clients.length || input.clients.length > 500) throw new Error("Selecione entre 1 e 500 clientes.");
  if (typeof input.reviewStatus !== "string" || (input.reviewStatus !== "" && !REVIEW_STATUSES.some(s => s.value === input.reviewStatus))) throw new Error("Selecione um status válido.");
  const clients = input.clients.map(c => {
    if (!c || typeof c.id !== "string" || !c.id.trim() || c.id.length > 100 || !Number.isSafeInteger(c.version) || c.version < 0) throw new Error("Atualize a tabela antes de salvar.");
    return { id: c.id, version: c.version };
  }).sort((a, b) => a.id.localeCompare(b.id));
  if (new Set(clients.map(c => c.id)).size !== clients.length) throw new Error("Há clientes repetidos na seleção.");
  return { clients, reviewStatus: input.reviewStatus };
}

/** One transaction and shared locks with single-row editing; never modify other fields or tasks. */
export async function applyBulkReview(tx: Prisma.TransactionClient, input: ReturnType<typeof parseBulkReview>, actor: string, now: Date, cycle: string, today: string) {
  const ids = input.clients.map(c => c.id);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('operations:' || selected.id)) FROM (SELECT unnest(${ids}::text[]) AS id ORDER BY id) selected`;
  const clients = await tx.client.findMany({ where: { id: { in: ids }, status: { not: "INACTIVE" } }, select: { id: true, operations: { select: { version: true } } } });
  const versions = new Map(clients.map(c => [c.id, c.operations?.version || 0]));
  if (clients.length !== ids.length || input.clients.some(c => versions.get(c.id) !== c.version)) throw new Error("Um dos clientes foi alterado por outra pessoa ou não está mais ativo. Recarregue a tabela e selecione novamente. Nenhuma alteração foi aplicada.");
  const checked = input.reviewStatus !== "";
  const patch = JSON.stringify({ reviewStatus: input.reviewStatus, reviewDate: checked ? today : "" });
  const checkedCycle = checked ? cycle : null, checkedAt = checked ? now : null, checkedBy = checked ? actor : null;
  await tx.$executeRaw`
    INSERT INTO client_operations ("clientId", fields, "checkedCycle", "checkedAt", "checkedBy", version, "updatedAt")
    SELECT selected.id, ${patch}::jsonb, ${checkedCycle}::text, ${checkedAt}::timestamp, ${checkedBy}::text, 1, ${now}::timestamp
    FROM unnest(${ids}::text[]) AS selected(id)
    ON CONFLICT ("clientId") DO UPDATE SET
      fields = (CASE WHEN jsonb_typeof(client_operations.fields) = 'object' THEN client_operations.fields ELSE '{}'::jsonb END) || EXCLUDED.fields,
      "checkedCycle" = EXCLUDED."checkedCycle", "checkedAt" = EXCLUDED."checkedAt", "checkedBy" = EXCLUDED."checkedBy",
      version = client_operations.version + 1, "updatedAt" = EXCLUDED."updatedAt"`;
  if (checked) {
    const prefix = "bulk_" + randomUUID() + "_";
    await tx.$executeRaw`
      INSERT INTO client_operation_reviews (id, "clientId", cycle, "checkedAt", "checkedBy", snapshot)
      SELECT ${prefix} || "clientId", "clientId", ${cycle}, ${now}::timestamp, ${actor}, fields
      FROM client_operations WHERE "clientId" = ANY(${ids}::text[])
      ON CONFLICT ("clientId", cycle) DO UPDATE SET "checkedAt" = EXCLUDED."checkedAt", "checkedBy" = EXCLUDED."checkedBy", snapshot = EXCLUDED.snapshot`;
  }
  return tx.clientOperations.findMany({ where: { clientId: { in: ids } } });
}

export function bulkReview(database: PrismaClient, body: unknown, actor: string, now: Date, cycle: string, today: string) {
  const input = parseBulkReview(body);
  return database.$transaction(tx => applyBulkReview(tx, input, actor, now, cycle, today), { maxWait: 5000, timeout: 30000 });
}
