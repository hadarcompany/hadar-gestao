import { TASK_INCLUDE } from "@/lib/task-transfer";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { orderProjectTasks, projectTaskOrderKey, readProjectTaskOrder } from "@/lib/project-task-order";

export const PROJECT_INCLUDE = {
  client: { select: { id: true, name: true } },
  tasks: { include: TASK_INCLUDE, orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }, { id: "asc" }] },
} satisfies Prisma.ProjectInclude;

export async function withProjectTaskOrder<T extends { id: string; tasks: { id: string }[] }>(projects: T[]) {
  if (!projects.length) return [] as (T & { taskOrderVersion: number })[];
  const settings = await prisma.workflowSetting.findMany({ where: { key: { in: projects.map(project => projectTaskOrderKey(project.id)) } }, select: { key: true, value: true } });
  const byKey = new Map(settings.map(setting => [setting.key, setting.value]));
  return projects.map(project => {
    const value = byKey.get(projectTaskOrderKey(project.id));
    return { ...project, tasks: orderProjectTasks<T["tasks"][number]>(project.tasks, value), taskOrderVersion: readProjectTaskOrder(value).version };
  });
}

export const PROJECT_STATUS_VALUES = ["PLANEJADO", "EM_ANDAMENTO", "PAUSADO", "CONCLUIDO"];
