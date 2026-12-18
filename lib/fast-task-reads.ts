import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { compactTask } from "@/lib/task-list";
import { getTodayKey } from "@/lib/dates";
import { orderProjectTasks, readProjectTaskOrder } from "@/lib/project-task-order";
import type { TaskData } from "@/lib/types";
import type { ProjectData } from "@/lib/projects";

// Explicit public columns. A future sensitive column must never leak through a
// to_jsonb(tasks.*) shortcut. All filters are parameters; only whitelisted sort
// identifiers are SQL fragments.
const taskSelect = Prisma.sql`
 SELECT t.id, t.title, t.type, NULL::text AS description, t.status, t.priority,
 t."startDate", t."dueDate", t."publishDate", t."completedAt", t."isExtra", t.area,
 t."projectId", t."labelIds", t."estimatedTime", t."actualTime", NULL::jsonb AS checklist,
 t."extraFields", t.tags, t."createdAt", t."updatedAt", t."clientId", t."createdById",
 t."descriptionUpdatedById", t."descriptionUpdatedAt", t."workflowRuleId",
 CASE WHEN tc.id IS NULL THEN NULL ELSE jsonb_build_object('id',tc.id,'name',tc.name,
   'logoUrl',CASE WHEN tc."logoUrl" IS NOT NULL THEN '/api/clients/'||tc.id||'/logo?v='||floor(extract(epoch FROM tc."updatedAt")*1000)::bigint::text ELSE NULL END) END AS client,
 CASE WHEN tp.id IS NULL THEN NULL ELSE jsonb_build_object('id',tp.id,'name',tp.name,'clientId',tp."clientId") END AS project,
 jsonb_build_object('id',cr.id,'name',cr.name) AS "createdBy",
 jsonb_build_object('updates',(SELECT count(*) FROM task_updates u WHERE u."taskId"=t.id),
   'attachments',(SELECT count(*) FROM task_attachments a WHERE a."taskId"=t.id)) AS "_count",
 COALESCE((SELECT jsonb_agg(jsonb_build_object('taskId',a."taskId",'userId',a."userId",'assignedAt',a."assignedAt",
   'user',jsonb_build_object('id',au.id,'name',au.name,'image',CASE WHEN au.image IS NOT NULL THEN '/api/users/'||au.id||'/avatar?v='||floor(extract(epoch FROM au."updatedAt")*1000)::bigint::text ELSE NULL END)))
   FROM task_assignees a JOIN users au ON au.id=a."userId" WHERE a."taskId"=t.id),'[]'::jsonb) AS assignees
 FROM tasks t LEFT JOIN clients tc ON tc.id=t."clientId"
 LEFT JOIN projects tp ON tp.id=t."projectId" JOIN users cr ON cr.id=t."createdById"`;

const dateFields = ["startDate", "dueDate", "publishDate", "completedAt", "createdAt", "updatedAt", "descriptionUpdatedAt", "assignedAt"];
function normalizeDates<T extends Record<string, unknown>>(record: T): T {
  const out = { ...record } as Record<string, unknown>;
  for (const key of dateFields) {
    const value = out[key];
    if (value instanceof Date) out[key] = value.toISOString();
    else if (typeof value === "string") {
      const date = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : value + "Z");
      if (!isNaN(date.getTime())) out[key] = date.toISOString();
    }
  }
  return out as T;
}
function taskRow(row: Record<string, unknown>): TaskData {
  const normalized = normalizeDates(row);
  if (Array.isArray(normalized.assignees)) normalized.assignees = normalized.assignees.map(assignment => normalizeDates(assignment));
  return compactTask(normalized as typeof row & { extraFields: unknown }) as unknown as TaskData;
}

export interface CompactTaskFilters {
  status?: string | null; active?: boolean; clientId?: string | null; priority?: string | null;
  assigneeId?: string | null; restrictedUserId?: string | null; projectId?: string | null;
  sort?: string; order?: string;
}
export function compactTaskQuery(filters: CompactTaskFilters) {
  const clauses: Prisma.Sql[] = [Prisma.sql`true`];
  if (filters.status) clauses.push(Prisma.sql`t.status::text=${filters.status}`);
  if (filters.active) clauses.push(Prisma.sql`t.status NOT IN ('COMPLETED','CANCELLED')`);
  if (filters.clientId) clauses.push(Prisma.sql`t."clientId"=${filters.clientId}`);
  if (filters.priority) clauses.push(Prisma.sql`t.priority::text=${filters.priority}`);
  if (filters.projectId) clauses.push(Prisma.sql`t."projectId"=${filters.projectId}`);
  if (filters.assigneeId) clauses.push(Prisma.sql`EXISTS(SELECT 1 FROM task_assignees af WHERE af."taskId"=t.id AND af."userId"=${filters.assigneeId})`);
  if (filters.restrictedUserId) clauses.push(Prisma.sql`(t."createdById"=${filters.restrictedUserId} OR EXISTS(SELECT 1 FROM task_assignees av WHERE av."taskId"=t.id AND av."userId"=${filters.restrictedUserId}))`);
  const sorts: Record<string, Prisma.Sql> = {
    dueDate: Prisma.sql`t."dueDate"`, createdAt: Prisma.sql`t."createdAt"`, updatedAt: Prisma.sql`t."updatedAt"`,
    title: Prisma.sql`t.title`, status: Prisma.sql`t.status`, priority: Prisma.sql`t.priority`,
    startDate: Prisma.sql`t."startDate"`, publishDate: Prisma.sql`t."publishDate"`,
  };
  const sort = filters.sort || "dueDate", direction = filters.order || "asc";
  if (!Object.hasOwn(sorts, sort) || !["asc", "desc"].includes(direction)) throw new Error("Ordenação inválida.");
  return Prisma.sql`${taskSelect} WHERE ${Prisma.join(clauses, " AND ")} ORDER BY ${sorts[sort]} ${direction === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`}`;
}
export async function loadCompactTasks(filters: CompactTaskFilters) {
  return (await prisma.$queryRaw<Record<string, unknown>[]>(compactTaskQuery(filters))).map(taskRow);
}

const projectSelect = Prisma.sql`SELECT p.id,p.name,p.description,p.kind,p.status,p.color,p."dueDate",p."clientId",p."createdById",p."createdAt",p."updatedAt",
 CASE WHEN c.id IS NULL THEN NULL ELSE jsonb_build_object('id',c.id,'name',c.name,'logoUrl',CASE WHEN c."logoUrl" IS NOT NULL THEN '/api/clients/'||c.id||'/logo?v='||floor(extract(epoch FROM c."updatedAt")*1000)::bigint::text ELSE NULL END) END AS client`;

export async function loadCompactProjects(kind?: string | null, projectId?: string) {
  const rows = await prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`${projectSelect},
    COALESCE(s.value,'{}'::jsonb) AS "orderState",
    COALESCE((SELECT jsonb_agg(to_jsonb(loaded)) FROM (${taskSelect} WHERE t."projectId"=p.id ORDER BY t."dueDate" ASC,t."createdAt" ASC,t.id ASC) loaded),'[]'::jsonb) AS tasks
    FROM projects p LEFT JOIN clients c ON c.id=p."clientId"
    LEFT JOIN workflow_settings s ON s.key='project-task-order:'||p.id
    WHERE ${kind ? Prisma.sql`p.kind=${kind}` : Prisma.sql`true`} AND ${projectId ? Prisma.sql`p.id=${projectId}` : Prisma.sql`true`} ORDER BY p."createdAt" DESC`);
  return rows.map(row => {
    const { orderState, ...project } = normalizeDates(row);
    const tasks = (row.tasks as Record<string, unknown>[]).map(taskRow);
    return { ...project, tasks: orderProjectTasks(tasks, orderState), taskOrderVersion: readProjectTaskOrder(orderState).version } as unknown as ProjectData;
  });
}

/** Project headers/counts only; tasks are read when a project is expanded. */
export async function loadProjectBoard(kind?: string | null) {
  const today = getTodayKey();
  const rows = await prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`${projectSelect},
    jsonb_build_object('allCount',count(t.id),'total',count(t.id) FILTER(WHERE t.status!='CANCELLED'),
      'done',count(t.id) FILTER(WHERE t.status='COMPLETED'),
      'overdue',count(t.id) FILTER(WHERE t.status NOT IN ('COMPLETED','CANCELLED') AND t."dueDate" < ${today}::date)) AS "taskSummary"
    FROM projects p LEFT JOIN clients c ON c.id=p."clientId" LEFT JOIN tasks t ON t."projectId"=p.id
    WHERE ${kind ? Prisma.sql`p.kind=${kind}` : Prisma.sql`true`} GROUP BY p.id,c.id ORDER BY p."createdAt" DESC`);
  return rows.map(row => ({ ...normalizeDates(row), tasks: [], tasksLoaded: false } as unknown as ProjectData));
}
