import type { Prisma } from "@prisma/client";

export async function lockProjectClient(tx: Prisma.TransactionClient, projectId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"project-client:" + projectId}))`;
}

/** A project with a client determines the client of every task in that project. */
export async function taskClientForProject(tx: Prisma.TransactionClient, projectId: string | null | undefined, clientId: string | null | undefined) {
  if (!projectId) return clientId || null;
  await lockProjectClient(tx, projectId);
  const project = await tx.project.findUniqueOrThrow({ where: { id: projectId }, select: { clientId: true } });
  return project.clientId || clientId || null;
}
