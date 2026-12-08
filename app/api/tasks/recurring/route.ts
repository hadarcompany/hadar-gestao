import { prisma } from "@/lib/prisma";
import { workflowAuth, workflowError } from "@/lib/workflows/http";
import { hasGlobalTaskAccess } from "@/lib/api-policy";
import { canEdit } from "@/lib/permissions";
import { parseRecurrence } from "@/lib/workflows/schedule";

const taskSelect = {
  id: true, title: true, status: true, createdById: true,
  client: { select: { id: true, name: true } },
  assignees: { select: { userId: true, user: { select: { id: true, name: true } } } },
} as const;

export async function GET(req: Request) {
  const access = await workflowAuth(req, "/api/tasks/recurring");
  if (access.response) return access.response;
  const auth = access.auth!;
  const global = hasGlobalTaskAccess(auth);
  const owned = { OR: [{ createdById: auth.id }, { assignees: { some: { userId: auth.id } } }] };
  try {
    const rules = await prisma.workflowTaskRule.findMany({
      where: global ? {} : { OR: [{ seedTask: owned }, { occurrences: { some: owned } }] },
      select: {
        id: true, config: true, enabled: true, nextAt: true, updatedAt: true, createdById: true, latestTaskId: true,
        seedTask: { select: taskSelect },
        // Personal users can manage a series through an occurrence they can access.
        occurrences: { where: owned, select: taskSelect, orderBy: { createdAt: "desc" }, take: 1 },
      },
      orderBy: [{ nextAt: "asc" }, { id: "asc" }],
    });
    const latest = await prisma.task.findMany({
      where: { id: { in: rules.map(rule => rule.latestTaskId) }, ...(!global ? owned : {}) }, select: taskSelect,
    });
    const byId = new Map(latest.map(task => [task.id, task]));
    const editable = canEdit(auth, "tarefas") || canEdit(auth, "meu-trabalho");
    return Response.json(rules.flatMap(rule => {
      const config = rule.config as { recurrence?: unknown } | null;
      if (!config?.recurrence) return []; // Reminder-only rules are not recurrences.
      const recurrence = parseRecurrence(config.recurrence);
      if (!recurrence) return [];
      const seedVisible = global || rule.seedTask.createdById === auth.id || rule.seedTask.assignees.some(a => a.userId === auth.id);
      const task = byId.get(rule.latestTaskId) || (seedVisible ? rule.seedTask : rule.occurrences?.[0]);
      if (!task) return [];
      return [{ id: rule.id, taskId: task.id, title: task.title, taskStatus: task.status, client: task.client,
        assignees: task.assignees.map(a => a.user), recurrence, enabled: rule.enabled, nextAt: rule.nextAt,
        updatedAt: rule.updatedAt, editable: editable && (rule.createdById === auth.id || hasGlobalTaskAccess(auth, true)) }];
    }));
  } catch (error) { return workflowError(error); }
}
