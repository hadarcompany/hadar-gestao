import test from "node:test";
import assert from "node:assert/strict";
import { createProjectTaskRules, projectTaskRules, type ProjectTaskRule } from "../lib/project-recurrence";
import { deleteProjectTasks } from "../lib/project-task-deletion";
import { loadRouteModule } from "./helpers/route-module";

test("copying a seed and multiple occurrences creates only one independent recurring series", async () => {
  const config = { recurrence: { mode: "weekly", days: [1], intervalDays: 7, time: "09:00", endDate: null }, leadMinutes: 60, dueTime: "09:00" };
  const source = await projectTaskRules({ workflowTaskRule: { findMany: async () => [{ id: "old", seedTaskId: "a", latestTaskId: "b", enabled: true, config }] } } as any,
    [{ id: "a", workflowRuleId: null }, { id: "b", workflowRuleId: "old" }]);
  const created: any[] = [], linked: any[] = [];
  const tx = {
    workflowTaskRule: { create: async ({ data }: any) => { created.push(data); return { id: "new" }; } },
    task: { updateMany: async (query: any) => linked.push(query) },
  };
  await createProjectTaskRules(tx as any, [{ id: "a2", dueDate: new Date("2027-01-04"), rule: source.get("a") }, { id: "b2", dueDate: new Date("2027-01-11"), rule: source.get("b") }], "user", date => date, new Date("2026-12-18"));
  assert.equal(created.length, 1);
  assert.equal(created[0].seedTaskId, "a2");
  assert.equal(created[0].latestTaskId, "b2");
  assert.equal(created[0].nextAt.toISOString(), "2027-01-18T12:00:00.000Z");
  assert.deepEqual(linked[0], { where: { id: { in: ["b2"] } }, data: { workflowRuleId: "new" } });
});

test("completion-based and paused series preserve their recurrence semantics", async () => {
  const rule: ProjectTaskRule = { key: "rule", seed: true, latest: true, enabled: false, config: { recurrence: { mode: "afterCompletion", days: [], intervalDays: 14, time: "09:00", endDate: "2027-02-01" }, dueTime: "09:00" } };
  const created: any[] = [];
  const tx = { workflowTaskRule: { create: async ({ data }: any) => { created.push(data); return { id: "new" }; } } };
  await createProjectTaskRules(tx as any, [{ id: "copy", dueDate: null, rule }], "user", () => "2027-03-01");
  assert.equal(created[0].enabled, false);
  assert.equal(created[0].nextAt, null);
  assert.equal(created[0].config.recurrence.intervalDays, 14);
  assert.equal(created[0].config.recurrence.endDate, "2027-03-01");
});

test("deleting project tasks rehomes a recurrence if other occurrences survive and only deletes scoped tasks", async () => {
  const calls: any[] = [];
  const tx = {
    task: {
      findMany: async () => [{ id: "seed" }, { id: "latest" }],
      update: async (args: any) => { calls.push(["taskUpdate", args]); },
      deleteMany: async (args: any) => { calls.push(["delete", args]); return { count: 2 }; },
    },
    notification: { deleteMany: async (args: any) => calls.push(["notification", args]) },
    workflowTaskRule: {
      findMany: async () => [
        { id: "survives", seedTaskId: "seed", latestTaskId: "latest", occurrences: [{ id: "outside" }] },
        { id: "deleted", seedTaskId: "latest", latestTaskId: "latest", occurrences: [] },
      ],
      update: async (args: any) => calls.push(["ruleUpdate", args]),
    },
  };
  assert.equal(await deleteProjectTasks(tx as any, "project"), 2);
  assert.deepEqual(calls[0], ["ruleUpdate", { where: { id: "survives" }, data: { seedTaskId: "outside", latestTaskId: "outside" } }]);
  assert.deepEqual(calls[1], ["taskUpdate", { where: { id: "outside" }, data: { workflowRuleId: null } }]);
  assert.deepEqual(calls.at(-1), ["delete", { where: { projectId: "project" } }]);
});

test("a project template retains recurrence and moves its end date when instantiated", async () => {
  const oldRule = { id: "old-rule", seedTaskId: "source-task", latestTaskId: "source-task", enabled: true,
    config: { recurrence: { mode: "monthly", days: [15], intervalDays: 7, time: "09:00", endDate: "2027-01-25" }, leadMinutes: null, dueTime: "09:00" } };
  const source = { id: "source", description: "Modelo", tasks: [{ id: "source-task", title: "Otimizar", description: null, type: null, priority: "MEDIUM", area: null, checklist: [], assignees: [{ userId: "person" }], dueDate: new Date("2027-01-15"), workflowRuleId: null }] };
  const saved: any[] = [], copies: any[] = [], rules: any[] = [], orders: any[] = [];
  const tx = {
    $executeRaw: async () => {},
    project: { findUniqueOrThrow: async () => source, create: async ({ data }: any) => { copies.push(data); return { id: "copy" }; } },
    projectTemplate: { create: async ({ data }: any) => { saved.push({ id: "model", ...data }); return saved[0]; }, findUniqueOrThrow: async () => saved[0] },
    workflowTaskRule: { findMany: async () => [oldRule], create: async ({ data }: any) => { rules.push(data); return { id: "new-rule" }; } },
    workflowSetting: { create: async ({ data }: any) => orders.push(data) },
    workflowRun: { findUnique: async () => null, create: async () => {} },
    user: { findMany: async () => [{ id: "person" }] },
    client: { findUniqueOrThrow: async () => ({ id: "client" }) },
  };
  const route = loadRouteModule("app/api/projects/templates/route.ts", {
    "@/lib/prisma": { prisma: { ...tx, $transaction: async (fn: any) => fn(tx) } },
    "@/lib/projects-server": { withProjectTaskOrder: async (projects: any) => projects },
    "@/lib/workflows/http": { workflowAuth: async () => ({ auth: { id: "admin" } }), text: (value: any) => value || "", workflowError: (error: Error) => Response.json({ error: error.message }, { status: 400 }) },
  });
  const post = (body: unknown) => route.POST(new Request("https://test.invalid/api/projects/templates", { method: "POST", body: JSON.stringify(body) }));
  assert.equal((await post({ name: "Modelo", projectId: "source" })).status, 201);
  assert.equal(saved[0].tasks[0].rule.endOffsetDays, 10);
  assert.equal((await post({ action: "instantiate", templateId: "model", name: "Cópia", clientId: "client", startDate: "2027-02-15", requestId: "00000000-0000-4000-8000-000000000001" })).status, 201);
  assert.equal(rules.length, 1);
  assert.equal(rules[0].seedTaskId, copies[0].tasks.create[0].id);
  assert.equal(rules[0].config.recurrence.endDate, "2027-02-25");
  assert.equal(orders[0].value.taskIds[0], rules[0].seedTaskId);
});
