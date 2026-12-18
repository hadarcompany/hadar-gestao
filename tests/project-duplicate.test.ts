import test from "node:test";
import assert from "node:assert/strict";
import { loadRouteModule } from "./helpers/route-module";
import { groupProjectMonths, projectMonthLabel, projectMonthOffset } from "../lib/project-months";
import { projectTaskOrderKey } from "../lib/project-task-order";

const date = (value: string) => new Date(`${value}T00:00:00Z`);

test("monthly groups keep the manual order within each month, separate years and preserve undated tasks", () => {
  const tasks = [{ id: "a", due: "2027-01-30" }, { id: "b", due: null }, { id: "c", due: "2026-12-31" }, { id: "d", due: "2027-01-01" }];
  assert.deepEqual(groupProjectMonths(tasks, item => item.due).map(([month, rows]) => [month, rows.map(row => row.id)]), [["2026-12", ["c"]], ["2027-01", ["a", "d"]], ["", ["b"]]]);
  assert.equal(projectMonthLabel("2027-01"), "Janeiro de 2027");
  assert.equal(projectMonthOffset("2026-12", "2027-02"), 2);
  assert.throws(() => projectMonthOffset("2026-13", "2027-02"));
});

function setup(withRecurrence = false) {
  const shared = { title: "Arte", description: "Descrição", type: "carrossel", priority: "HIGH", area: "Criação", isExtra: false, estimatedTime: 1, labelIds: ["label"], tags: ["arte"], clientId: "client", startDate: date("2027-01-28"), dueDate: date("2027-01-31"), publishDate: date("2027-02-03"), status: "COMPLETED", completedAt: date("2027-01-30"), actualTime: 2, checklist: [{ id: "a", text: "Criar", checked: true }], assignees: [{ userId: "member" }], extraFields: { qtd_slides: 4, monday: { group: "Criação", sourceItemId: "old" }, recurrenceSource: "rule" } };
  const project = { id: "original", name: "Janeiro", description: "Social media", clientId: "client", color: "#123456", dueDate: date("2027-01-31"), tasks: [{ ...shared, id: "first" }, { ...shared, id: "second", clientId: null, title: "Sem prazo", dueDate: null, publishDate: null, startDate: null }] };
  const copies: any[] = [], tasks: any[] = [], members: any[] = [];
  const runs = new Map<string, string>(), settings = new Map<string, unknown>();
  const recurring: any[] = [];
  let allowed = true, fail = false;
  const db = {
    $executeRaw: async () => {},
    project: { findUniqueOrThrow: async () => project, create: async ({ data }: any) => { const copy = { ...data, id: "new" }; copies.push(copy); return copy; } },
    task: { createMany: async ({ data }: any) => { tasks.push(...data); }, updateMany: async ({ where, data }: any) => { for (const task of tasks) if (where.id.in.includes(task.id)) Object.assign(task, data); } },
    taskAssignee: { createMany: async ({ data }: any) => { if (fail) throw Error("Falha"); members.push(...data); } },
    workflowSetting: { findUnique: async () => ({ value: { taskIds: ["second", "first"], version: 2 } }), create: async ({ data }: any) => { settings.set(data.key, data.value); } },
    workflowRun: { findUnique: async ({ where }: any) => runs.has(where.key) ? { resultId: runs.get(where.key) } : null, create: async ({ data }: any) => { runs.set(data.key, data.resultId); } },
    workflowTaskRule: {
      findMany: async () => withRecurrence ? [{ id: "original-rule", seedTaskId: "first", latestTaskId: "first", enabled: true, config: { recurrence: { mode: "monthly", days: [31], intervalDays: 7, time: "09:00", endDate: "2027-03-31" }, leadMinutes: null, dueTime: "09:00" } }] : [],
      create: async ({ data }: any) => { recurring.push(data); return { id: "new-rule" }; },
    },
  };
  const prisma = { $transaction: async (fn: any) => {
    try { return await fn(db); } catch (error) { copies.length = tasks.length = members.length = 0; runs.clear(); settings.clear(); throw error; }
  } };
  const route = loadRouteModule("app/api/projects/[id]/duplicate/route.ts", {
    "@/lib/prisma": { prisma },
    "@/lib/permissions": { canEdit: () => allowed },
    "@/lib/workflows/http": {
      workflowAuth: async () => ({ auth: { id: "admin" } }),
      text: (value: string | null | undefined, max: number, required = false) => { if (value == null && !required) return ""; if (typeof value !== "string" || value.length > max || (required && !value.trim())) throw Error("Campo inválido"); return value.trim(); },
      workflowError: () => Response.json({ error: "Falha" }, { status: 400 }),
    },
    "@/lib/task-transfer": { resetChecklistForClone: (list: any[]) => list.map(item => ({ ...item, id: "new-check", checked: false })) },
    "@/lib/fast-task-reads": { loadCompactProjects: async () => copies },
  });
  const post = (overrides: any = {}) => route.POST(new Request("https://test.invalid/api/projects/original/duplicate", { method: "POST", body: JSON.stringify({ name: "Fevereiro", month: "2027-02", requestId: "3dc03d03-b60e-4aa7-8bcc-59b7dd994abb", ...overrides }) }), { params: Promise.resolve({ id: "original" }) });
  return { post, copies, tasks, members, runs, settings, project, recurring, deny: () => { allowed = false; }, fail: () => { fail = true; } };
}

test("duplicating a project recreates its recurrence as an independent rule and shifts its end date", async () => {
  const s = setup(true);
  assert.equal((await s.post()).status, 201);
  assert.equal(s.recurring.length, 1);
  assert.equal(s.recurring[0].seedTaskId, s.tasks[1].id);
  assert.equal(s.recurring[0].latestTaskId, s.tasks[1].id);
  assert.equal(s.recurring[0].enabled, true);
  assert.equal(s.recurring[0].config.recurrence.endDate, "2027-04-30");
  assert.equal((await s.post()).status, 201);
  assert.equal(s.recurring.length, 1);
  const without = setup(true);
  assert.equal((await without.post({ copyRecurrences: false })).status, 201);
  assert.equal(without.recurring.length, 0);
});

test("duplicate preserves structure and ordering, moves dates by calendar month, and resets task completion", async () => {
  const s = setup();
  assert.equal((await s.post()).status, 201);
  assert.equal(s.copies[0].dueDate.toISOString(), date("2027-02-28").toISOString());
  assert.equal(s.copies[0].clientId, "client");
  assert.equal(s.tasks[0].title, "Sem prazo");
  assert.equal(s.tasks[0].clientId, "client");
  assert.equal(s.tasks[0].dueDate, null);
  assert.equal(s.tasks[1].dueDate.toISOString(), date("2027-02-28").toISOString());
  assert.equal(s.tasks[1].publishDate.toISOString(), date("2027-03-03").toISOString());
  assert.equal(s.tasks[1].status, "PENDING");
  assert.equal(s.tasks[1].completedAt, undefined);
  assert.equal(s.tasks[1].actualTime, undefined);
  assert.equal(s.tasks[1].checklist[0].checked, false);
  assert.equal(s.tasks[1].extraFields.monday, undefined);
  assert.equal(s.tasks[1].extraFields.recurrenceSource, undefined);
  assert.equal(s.tasks[1].extraFields.taskCategory, "criacao");
  assert.equal(s.tasks[1].extraFields.qtd_slides, 4);
  assert.deepEqual(s.tasks[1].labelIds, ["label"]);
  assert.deepEqual(s.members.map(item => item.userId), ["member", "member"]);
  assert.deepEqual(JSON.parse(JSON.stringify(s.settings.get(projectTaskOrderKey("new")))), { taskIds: s.tasks.map(task => task.id), version: 1 });
  assert.equal(s.project.tasks[0].checklist[0].checked, true);
  assert.equal((await s.post()).status, 201);
  assert.equal(s.tasks.length, 2);
  assert.equal(s.copies.length, 1);
});

test("duplicate enforces task edit permission, validates month and rolls back partial failures", async () => {
  const denied = setup(); denied.deny();
  assert.equal((await denied.post()).status, 403);
  assert.equal(denied.copies.length, 0);
  const invalid = setup();
  assert.equal((await invalid.post({ month: "2027-13" })).status, 400);
  assert.equal(invalid.copies.length, 0);
  const failing = setup(); failing.fail();
  assert.equal((await failing.post()).status, 400);
  assert.equal(failing.copies.length, 0);
  assert.equal(failing.tasks.length, 0);
  assert.equal(failing.runs.size, 0);
});
