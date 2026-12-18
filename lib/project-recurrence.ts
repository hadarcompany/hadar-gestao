import type { Prisma } from "@prisma/client";
import { newTaskWorkflow } from "@/lib/workflows/new-task-workflow";
import { atLocal, nextOccurrence } from "@/lib/workflows/schedule";

export interface ProjectTaskRule {
  key: string;
  config: Prisma.JsonValue;
  enabled: boolean;
  seed: boolean;
  latest: boolean;
  endOffsetDays?: number | null;
}

type SourceTask = { id: string; workflowRuleId: string | null };
type CopiedTask = { id: string; dueDate: Date | null; rule?: ProjectTaskRule };

/** Each copied series gets its own rule, even when several of its occurrences are copied. */
export async function projectTaskRules(db: Pick<Prisma.TransactionClient, "workflowTaskRule">, tasks: SourceTask[]) {
  const ids = tasks.map(task => task.id);
  const ruleIds = tasks.flatMap(task => task.workflowRuleId ? [task.workflowRuleId] : []);
  const definitions = await db.workflowTaskRule.findMany({
    where: { OR: [{ seedTaskId: { in: ids } }, { id: { in: ruleIds } }] },
    select: { id: true, seedTaskId: true, latestTaskId: true, config: true, enabled: true },
  });
  const bySeed = new Map(definitions.map(rule => [rule.seedTaskId, rule]));
  const byId = new Map(definitions.map(rule => [rule.id, rule]));
  const result = new Map<string, ProjectTaskRule>();
  for (const task of tasks) {
    const rule = bySeed.get(task.id) || (task.workflowRuleId ? byId.get(task.workflowRuleId) : undefined);
    if (rule) result.set(task.id, { key: rule.id, config: rule.config, enabled: rule.enabled, seed: rule.seedTaskId === task.id, latest: rule.latestTaskId === task.id });
  }
  return result;
}

export async function createProjectTaskRules(
  tx: Pick<Prisma.TransactionClient, "workflowTaskRule" | "task">,
  tasks: CopiedTask[],
  createdById: string,
  shiftEndDate: (date: string, rule: ProjectTaskRule) => string,
  now = new Date(),
) {
  const groups = new Map<string, CopiedTask[]>();
  for (const task of tasks) {
    if (!task.rule) continue;
    const group = groups.get(task.rule.key) || [];
    group.push(task);
    groups.set(task.rule.key, group);
  }
  for (const group of groups.values()) {
    const rule = group[0].rule!;
    const config = newTaskWorkflow(rule.config);
    if (!config) continue;
    if (config.recurrence.endDate) config.recurrence.endDate = shiftEndDate(config.recurrence.endDate, rule);
    const seed = group.find(task => task.rule?.seed) || group[0];
    const sorted = [...group].sort((a, b) => +(b.dueDate || 0) - +(a.dueDate || 0));
    const latest = group.find(task => task.rule?.latest) || sorted[0];
    const latestDate = sorted[0].dueDate;
    const planned = latestDate ? atLocal(latestDate.toISOString().slice(0, 10), config.recurrence.time) : now;
    const created = await tx.workflowTaskRule.create({ data: {
      seedTaskId: seed.id, latestTaskId: latest.id, createdById, enabled: rule.enabled,
      config: config as unknown as Prisma.InputJsonValue,
      nextAt: nextOccurrence(config.recurrence, planned > now ? planned : now, null),
    }, select: { id: true } });
    const occurrences = group.filter(task => task.id !== seed.id).map(task => task.id);
    if (occurrences.length) await tx.task.updateMany({ where: { id: { in: occurrences } }, data: { workflowRuleId: created.id } });
  }
}
