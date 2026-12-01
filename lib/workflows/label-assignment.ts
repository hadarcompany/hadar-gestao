import type { Prisma } from "@prisma/client";
export const labelRuleKey = (labelId: string) => `label-assignment:${labelId}`;
export interface LabelAssignmentRule { enabled: boolean; userIds: string[] }
export function parseLabelRule(input: unknown): LabelAssignmentRule {
  const rule = input as Partial<LabelAssignmentRule> | null;
  if (!rule || typeof rule.enabled !== "boolean" || !Array.isArray(rule.userIds) || rule.userIds.length > 30 || rule.userIds.some(id => typeof id !== "string" || !id || id.length > 100)) throw Error("Revise os responsáveis da regra.");
  const userIds = [...new Set(rule.userIds)];
  if (rule.enabled && !userIds.length) throw Error("Selecione pelo menos um responsável.");
  return { enabled: rule.enabled, userIds };
}
export function labelIdsInput(input: unknown): string[] {
  if (!Array.isArray(input) || input.length > 100 || input.some(id => typeof id !== "string" || !id || id.length > 100)) throw Error("Etiquetas inválidas.");
  return [...new Set(input)];
}
export async function labelAssignment(tx: Prisma.TransactionClient, before: string[], after: string[]): Promise<string[] | null> {
  const added = after.filter(id => !before.includes(id));
  if (!added.length) return null;
  const [labels, settings] = await Promise.all([tx.taskLabel.findMany({ where: { id: { in: added } }, select: { id: true } }), tx.workflowSetting.findMany({ where: { key: { in: added.map(labelRuleKey) } }, select: { key: true, value: true } })]);
  const keys = new Set(labels.map(label => labelRuleKey(label.id))), ids = new Set<string>();
  for (const setting of settings) {
    if (!keys.has(setting.key)) continue;
    const rule = setting.value as unknown as LabelAssignmentRule;
    if (rule?.enabled && Array.isArray(rule.userIds)) for (const id of rule.userIds) ids.add(id);
  }
  if (!ids.size) return null;
  const users = await tx.user.findMany({ where: { id: { in: [...ids] } }, select: { id: true } });
  return users.length ? users.map(user => user.id).sort() : null;
}
export async function notifyLabelAssignment(tx: Prisma.TransactionClient, task: { id: string; title: string; updatedAt: Date }, userIds: string[], previous: string[]) {
  const recipients = userIds.filter(id => !previous.includes(id));
  if (recipients.length) await tx.notification.createMany({ data: recipients.map(userId => ({ userId, type: "TRANSFER" as const, taskId: task.id, title: `Tarefa atribuída por etiqueta: ${task.title}`, dedupeKey: `label-rule:${task.id}:${task.updatedAt.getTime()}:${userId}` })), skipDuplicates: true });
}
