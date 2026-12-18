import type { Prisma } from "@prisma/client";

/** Deleting an entire project must leave any series that still has tasks elsewhere usable. */
export async function deleteProjectTasks(tx: Prisma.TransactionClient, projectId: string) {
  const ids = (await tx.task.findMany({ where: { projectId }, select: { id: true } })).map(task => task.id);
  if (!ids.length) return 0;
  const removed = new Set(ids);
  const rules = await tx.workflowTaskRule.findMany({
    where: { OR: [{ seedTaskId: { in: ids } }, { latestTaskId: { in: ids } }] },
    select: {
      id: true, seedTaskId: true, latestTaskId: true,
      occurrences: { where: { id: { notIn: ids } }, select: { id: true }, orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }, { id: "desc" }] },
    },
  });
  for (const rule of rules) {
    const seedRemoved = removed.has(rule.seedTaskId);
    const surviving = rule.occurrences[0]?.id;
    if (seedRemoved && !surviving) continue; // The rule is deleted by its seed's foreign key.
    const seedTaskId = seedRemoved ? surviving! : rule.seedTaskId;
    const latestTaskId = removed.has(rule.latestTaskId) ? surviving || seedTaskId : rule.latestTaskId;
    await tx.workflowTaskRule.update({ where: { id: rule.id }, data: { seedTaskId, latestTaskId } });
    if (seedRemoved) await tx.task.update({ where: { id: seedTaskId }, data: { workflowRuleId: null } });
  }
  await tx.notification.deleteMany({ where: { taskId: { in: ids } } });
  return (await tx.task.deleteMany({ where: { projectId } })).count;
}
