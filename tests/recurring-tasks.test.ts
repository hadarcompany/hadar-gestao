import test from "node:test";
import assert from "node:assert/strict";
import { loadRouteModule } from "./helpers/route-module";
import { cancelledTaskBlocksRecurrence, defaultTaskRecurrence, recurrenceFrequency, recurrenceState, nextPlannedOccurrence } from "../lib/workflows/recurring-tasks";
import { canVisitPage } from "../lib/page-access";
import { guardApiRequest } from "../lib/api-guard";
import { parseRecurrence, nextOccurrence, atLocal, localDay } from "../lib/workflows/schedule";

const admin = { id: "admin", name: "Admin", role: "ADMIN", permissions: null };
const personal = { id: "staff", name: "Staff", role: "MEMBER", permissions: { "meu-trabalho": "edit" } };
const recurrence = { mode: "weekly" as const, days: [1, 2, 5], intervalDays: 7, time: "08:00", endDate: null };
const task = (id: string, owner = "admin") => ({ id, title: `Task ${id}`, status: "IN_PROGRESS", createdById: owner, client: { id: "client", name: "Client" }, assignees: [{ userId: owner, user: { id: owner, name: owner } }] });

test("recurring list authorizes first, returns one row per series, includes paused and excludes reminders", async () => {
  let calls = 0;
  const queries: any[] = [];
  const db = {
    workflowTaskRule: { findMany: async (query: any) => { ++calls; queries.push(query); return [
      { id: "series", seedTask: task("seed"), latestTaskId: "latest", createdById: "admin", config: { recurrence }, enabled: false, nextAt: null, updatedAt: new Date() },
      { id: "reminder", seedTask: task("reminder"), latestTaskId: "reminder", config: { recurrence: null, leadMinutes: 60 } },
    ]; } }, task: { findMany: async () => [task("latest")] },
  };
  const make = (auth: any) => loadRouteModule("app/api/tasks/recurring/route.ts", {
    "@/lib/prisma": { prisma: db },
    "@/lib/workflows/http": { workflowAuth: async (req: Request, route: string) => !auth ? { response: Response.json({}, { status: 401 }) } : { auth, response: await guardApiRequest(auth, req, route) }, workflowError: (error: Error) => { throw error; } },
  });
  const request = () => new Request("https://app.test/api/tasks/recurring");
  assert.equal((await make(null).GET(request())).status, 401);
  assert.equal((await make({ ...personal, permissions: {} }).GET(request())).status, 403);
  assert.equal(calls, 0);
  const rows = await (await make(admin).GET(request())).json();
  assert.equal(rows.length, 1); assert.equal(rows[0].taskId, "latest"); assert.equal(rows[0].enabled, false);
  assert.deepEqual(rows[0].assignees, [{ id: "admin", name: "admin" }]);
  assert.equal(rows[0].editable, true); assert.equal(rows[0].createdById, undefined); assert.equal(rows[0].config, undefined);
  assert.equal(queries[0].select.seedTask.select.description, undefined);
});

test("personal recurrence listing scopes seed and occurrences and never exposes another owner's seed", async () => {
  let query: any, taskQuery: any;
  const owned = task("owned", "staff");
  const db = { workflowTaskRule: { findMany: async (q: any) => { query = q; return [{ id: "series", seedTask: task("private"), occurrences: [owned], latestTaskId: "private-latest", createdById: "admin", config: { recurrence }, enabled: true }]; } }, task: { findMany: async (q: any) => { taskQuery = q; return []; } } };
  const route = loadRouteModule("app/api/tasks/recurring/route.ts", { "@/lib/prisma": { prisma: db }, "@/lib/workflows/http": { workflowAuth: async () => ({ auth: personal }), workflowError: (e: Error) => { throw e; } } });
  const rows = await (await route.GET(new Request("https://app.test/api/tasks/recurring?all=1"))).json();
  assert.equal(rows[0].taskId, "owned"); assert.equal(rows[0].title, "Task owned"); assert.equal(rows[0].editable, false);
  assert.equal(query.where.OR[0].seedTask.OR[0].createdById, "staff");
  assert.equal(taskQuery.where.AND[1].OR[0].createdById, "staff");
  assert.equal(taskQuery.where.AND[0].OR[1].AND[1].status.notIn.join(","), "COMPLETED,CANCELLED");
});

test("first task on December10 is the upcoming occurrence even when the worker creates the following task on December15", () => {
  const monthly = { ...recurrence, mode: "monthly" as const, days: [1, 5, 10, 15, 20] };
  const cursor = atLocal("2026-12-15", "08:00"), now = atLocal("2026-12-08", "16:00");
  const tasks = [{ dueDate: new Date("2026-12-10T00:00:00Z"), status: "PENDING" }];
  const result = nextPlannedOccurrence(monthly, cursor, tasks, now);
  assert.deepEqual(result, { nextOccurrenceAt: "2026-12-10T11:00:00.000Z", nextAlreadyCreated: true });
  assert.equal(cursor.toISOString(), "2026-12-15T11:00:00.000Z");
  assert.equal(tasks.length, 1);
});

test("planned occurrence excludes past, completed/cancelled and undated tasks and handles prepared occurrences", () => {
  const now = atLocal("2026-12-08", "16:00"), cursor = atLocal("2026-12-20", "08:00");
  const task = (day: string, status = "PENDING") => ({ dueDate: new Date(day + "T00:00:00Z"), status });
  const result = nextPlannedOccurrence(recurrence, cursor, [task("2026-12-05"), task("2026-12-09", "CANCELLED"), task("2026-12-09", "COMPLETED"), task("2026-12-15"), task("2026-12-10"), { dueDate: null, status: "PENDING" }], now);
  assert.equal(result.nextOccurrenceAt, "2026-12-10T11:00:00.000Z"); assert.equal(result.nextAlreadyCreated, true);
  assert.deepEqual(nextPlannedOccurrence(recurrence, atLocal("2026-12-09", "08:00"), [task("2026-12-10")], now), { nextOccurrenceAt: "2026-12-09T11:00:00.000Z", nextAlreadyCreated: false });
  assert.deepEqual(nextPlannedOccurrence(recurrence, null, [task("2026-12-10")], now), { nextOccurrenceAt: "2026-12-10T11:00:00.000Z", nextAlreadyCreated: true });
  assert.deepEqual(nextPlannedOccurrence(recurrence, null, [task("2026-12-05")], now), { nextOccurrenceAt: null, nextAlreadyCreated: false });
});

test("pause is locked, flag-only and refuses stale versions and unauthorized series editors", async () => {
  const version = new Date("2026-12-08T12:00:00Z"); let saved: any, locked = false;
  let rule = { id: "series", seedTaskId: "seed", createdById: "admin", latestTaskId: "latest", config: { recurrence, leadMinutes: 60 }, updatedAt: version };
  const tx = { task: { findUniqueOrThrow: async () => ({ workflowRuleId: "series" }) }, $executeRaw: async () => { locked = true; }, workflowTaskRule: { findUniqueOrThrow: async () => rule, update: async (q: any) => { assert.ok(locked); saved = q; return { ...rule, ...q.data }; } } };
  const make = (auth: any) => loadRouteModule("app/api/tasks/[id]/workflow/route.ts", {
    "@/lib/prisma": { prisma: { $transaction: (fn: any) => fn(tx) } },
    "@/lib/workflows/http": { workflowAuth: async () => ({ auth }), workflowError: (e: Error) => Response.json({ error: e.message }, { status: 400 }) },
    "@/lib/workflows/schedule": { parseRecurrence, nextOccurrence, atLocal, localDay },
  });
  const request = (body: any) => new Request("https://app.test/api/tasks/seed/workflow", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const context = { params: Promise.resolve({ id: "seed" }) };
  assert.equal((await make(personal).PATCH(request({ enabled: false, expectedUpdatedAt: version.toISOString() }), context)).status, 400);
  assert.equal(saved, undefined);
  assert.equal((await make(admin).PATCH(request({ enabled: false, expectedUpdatedAt: "stale" }), context)).status, 400);
  assert.equal(saved, undefined);
  assert.equal((await make(admin).PATCH(request({ enabled: false, expectedUpdatedAt: version.toISOString(), recurrence: null }), context)).status, 200);
  assert.deepEqual(JSON.parse(JSON.stringify((saved as any).data)), { enabled: false });
});

test("recurrence labels and page access distinguish paused, expired and completion waiting", () => {
  assert.equal(recurrenceFrequency(recurrence), "Toda semana: Seg, Ter, Sex");
  assert.equal(recurrenceFrequency({ ...recurrence, mode: "monthly", days: [4, 20] }), "Todo mês: 4, 20");
  const base = { recurrence, enabled: true, nextAt: null, taskStatus: "IN_PROGRESS" };
  assert.equal(recurrenceState({ ...base, enabled: false }, "2026-12-08"), "Pausada");
  assert.equal(recurrenceState({ ...base, recurrence: { ...recurrence, endDate: "2026-12-07" } }, "2026-12-08"), "Encerrada");
  assert.equal(recurrenceState({ ...base, recurrence: { ...recurrence, mode: "afterCompletion" } }, "2026-12-08"), "Aguarda conclusão");
  assert.equal(canVisitPage(personal as any, "/tarefas-recorrentes"), true);
  assert.equal(canVisitPage({ ...personal, permissions: {} } as any, "/tarefas-recorrentes"), false);
});

test("cancelar uma ocorrência não cancela a série semanal ou mensal; pausa e fim continuam válidos", () => {
  const base = { recurrence, enabled: true, nextAt: "2026-12-11T12:00:00Z", taskStatus: "CANCELLED" };
  assert.equal(recurrenceState(base, "2026-12-09"), "Ativa");
  assert.equal(recurrenceState({ ...base, recurrence: { ...recurrence, mode: "monthly" } }, "2026-12-09"), "Ativa");
  assert.equal(recurrenceState({ ...base, enabled: false }, "2026-12-09"), "Pausada");
  assert.equal(recurrenceState({ ...base, recurrence: { ...recurrence, endDate: "2026-12-08" } }, "2026-12-09"), "Encerrada");
  assert.equal(recurrenceState({ ...base, recurrence: { ...recurrence, mode: "afterCompletion" } }, "2026-12-09"), "Tarefa cancelada");
  assert.equal(cancelledTaskBlocksRecurrence(recurrence, "CANCELLED"), false);
});

test("cadastro recorrente usa o dia da primeira tarefa sem deslocamento por fuso", () => {
  const first = defaultTaskRecurrence("2026-12-09");
  assert.deepEqual(first.days, [3]);
  assert.equal(first.mode, "weekly");
  assert.equal(defaultTaskRecurrence("2027-01-03").days[0], 0);
  first.days.push(5);
  assert.deepEqual(defaultTaskRecurrence("2026-12-09").days, [3]);
});

test("worker gera apenas uma ocorrência fixa e reaproveita tarefa da mesma série no dia agendado", async () => {
  const scheduled = atLocal("2026-12-11", "09:00");
  let created = 0;
  let alreadyAtDeadline: { id: string } | null = null;
  const runs = new Map<string, unknown>();
  const rule = { id: "series", seedTaskId: "seed", latestTaskId: "cancelled", enabled: true, createdById: "admin", nextAt: scheduled, config: { recurrence: { ...recurrence, days: [1,3,5], time: "09:00" }, leadMinutes: null, dueTime: "09:00" } };
  const cancelled = { id: "cancelled", title: "Revisar o tráfego pago", status: "CANCELLED", description: "Conferir campanhas", checklist: [], labelIds: [], tags: [], extraFields: {}, assignees: [{ userId: "tiago" }, { userId: "felipe" }] };
  const tx = {
    $queryRaw: async () => [{ locked: true }],
    task: {
      findUnique: async () => cancelled,
      findFirst: async ({ where }: { where: { OR: unknown[]; dueDate: { gte: Date; lt: Date } } }) => {
        assert.equal(JSON.stringify(where.OR), JSON.stringify([{ id: "seed" }, { workflowRuleId: "series" }]));
        assert.equal(where.dueDate.gte.toISOString(), "2026-12-11T00:00:00.000Z");
        assert.equal(where.dueDate.lt.toISOString(), "2026-12-12T00:00:00.000Z");
        return alreadyAtDeadline;
      },
      create: async ({data}: any) => { created++; assert.equal(data.status, undefined); assert.equal(data.dueDate.toISOString(), "2026-12-11T00:00:00.000Z"); assert.deepEqual(data.assignees.create.map((a: any) => a.userId), ["tiago", "felipe"]); return { ...data, id: "new-task" }; },
    },
    workflowTaskRule: { findUnique: async () => rule, update: async ({data}: any) => Object.assign(rule, data) },
    workflowRun: { findUnique: async ({where}: any) => runs.get(where.key), create: async ({data}: any) => { runs.set(data.key, data); return data; } },
  };
  const database = { $queryRaw: async (sql: TemplateStringsArray) => { const text = sql.join("?"); if (text.includes("SELECT r.id")) { assert.match(text, /IN \('weekly','monthly'\)/); return [{id:rule.id,seedTaskId:rule.seedTaskId}]; } return []; }, $transaction: async (fn: any) => fn(tx), workflowSetting: { upsert: async () => ({}) } };
  const worker = loadRouteModule("lib/workflows/worker.ts", {
    "@/lib/prisma": { prisma: database },
    "./schedule": { atLocal, localDay, nextOccurrence },
    "./recurring-tasks": { cancelledTaskBlocksRecurrence },
    "./label-assignment": { labelAssignment: async () => null, notifyLabelAssignment: async () => {} },
    "@/lib/weekly-checkin-server": { createWeeklyCheckinTasks: async () => 0 },
    "./client-events": { processCustomerQueue: async () => {} },
  });
  assert.equal((await worker.runWorkflowWorker(scheduled)).generated, 1);
  assert.equal(cancelled.status, "CANCELLED");
  assert.equal(rule.nextAt.toISOString(), "2026-12-14T12:00:00.000Z");
  rule.nextAt = scheduled; rule.latestTaskId = cancelled.id;
  assert.equal((await worker.runWorkflowWorker(scheduled)).generated, 0);
  assert.equal(created, 1);
  runs.clear();
  alreadyAtDeadline = { id: "seed" };
  assert.equal((await worker.runWorkflowWorker(scheduled)).generated, 0);
  assert.equal(created, 1);
  assert.equal(rule.latestTaskId, "seed");
  assert.equal(rule.nextAt.toISOString(), "2026-12-14T12:00:00.000Z");
  assert.equal((runs.get(`occurrence:series:${scheduled.toISOString()}`) as { resultId: string }).resultId, "seed");
  rule.enabled = false;
  assert.equal((await worker.runWorkflowWorker(scheduled)).generated, 0);
  rule.enabled = true; rule.config.recurrence.mode = "afterCompletion" as any;
  assert.equal((await worker.runWorkflowWorker(scheduled)).generated, 0);
  assert.equal(created, 1);
});

test("resume computes a future weekly occurrence without overwriting config and refuses an expired completion series", async () => {
  const version = new Date("2026-12-08T12:00:00Z"); let saved: any;
  const rule = { id: "series", seedTaskId: "seed", createdById: "admin", latestTaskId: "latest", updatedAt: version, config: { recurrence: { ...recurrence, endDate: null as string | null }, leadMinutes: 120 } };
  const tx = { $executeRaw: async () => 1, task: { findUniqueOrThrow: async ({ where }: any) => where.id === "latest" ? { dueDate: null, status: "IN_PROGRESS", completedAt: null } : { workflowRuleId: "series" } }, workflowTaskRule: { findUniqueOrThrow: async () => rule, update: async (q: any) => { saved = q; return { ...rule, ...q.data }; } } };
  const route = loadRouteModule("app/api/tasks/[id]/workflow/route.ts", { "@/lib/prisma": { prisma: { $transaction: (fn: any) => fn(tx) } }, "@/lib/workflows/http": { workflowAuth: async () => ({ auth: admin }), workflowError: (e: Error) => Response.json({ error: e.message }, { status: 400 }) }, "@/lib/workflows/schedule": { parseRecurrence, nextOccurrence, atLocal, localDay } });
  const request = () => new Request("https://app.test/api/tasks/seed/workflow", { method: "PATCH", body: JSON.stringify({ enabled: true, expectedUpdatedAt: version.toISOString() }) });
  const context = { params: Promise.resolve({ id: "seed" }) };
  assert.equal((await route.PATCH(request(), context)).status, 200);
  assert.equal(saved.data.enabled, true); assert.ok(saved.data.nextAt > new Date()); assert.equal(saved.data.config, undefined);
  saved = undefined; rule.config.recurrence = { ...recurrence, mode: "afterCompletion", endDate: "2000-01-01" } as any;
  const expired = await route.PATCH(request(), context);
  assert.equal(expired.status, 400); assert.match((await expired.json()).error, /encerrou/); assert.equal(saved, undefined);
});
