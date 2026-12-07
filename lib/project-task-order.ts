export const projectTaskOrderKey = (projectId: string) => `project-task-order:${projectId}`;
export interface ProjectTaskOrder { taskIds: string[]; version: number }

export function readProjectTaskOrder(value: unknown): ProjectTaskOrder {
  const order = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return {
    taskIds: Array.isArray(order.taskIds) ? [...new Set(order.taskIds.filter((id): id is string => typeof id === "string"))] : [],
    version: typeof order.version === "number" && Number.isSafeInteger(order.version) && order.version >= 0 ? order.version : 0,
  };
}

/** Removed tasks are ignored; new tasks keep their default order at the end. */
export function orderProjectTasks<T extends { id: string }>(tasks: T[], value: unknown): T[] {
  const { taskIds } = readProjectTaskOrder(value);
  const byId = new Map(tasks.map(task => [task.id, task]));
  const ordered = taskIds.flatMap(id => { const task = byId.get(id); byId.delete(id); return task ? [task] : []; });
  return [...ordered, ...byId.values()];
}

export function moveProjectTask(ids: string[], id: string, index: number): string[] {
  if (!ids.includes(id)) return ids;
  const remaining = ids.filter(value => value !== id);
  remaining.splice(Math.max(0, Math.min(remaining.length, index)), 0, id);
  return remaining;
}
