import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { loadRouteModule } from "./helpers/route-module";
import { compactTaskQuery } from "../lib/fast-task-reads";
import { guardApiRequest } from "../lib/api-guard";
import { projectTaskProgress } from "../lib/projects";

const admin = { id: "admin", name: "Admin", email: "admin@example.test", role: "ADMIN" as const, permissions: null, image: null };
test("compact SQL parameterizes every filter and preserves personal ownership alongside assignee filters", () => {
  const malicious = "x' OR true --";
  const query = compactTaskQuery({ clientId: malicious, assigneeId: "other", restrictedUserId: "current", active: true, status: "IN_PROGRESS", priority: "HIGH", sort: "publishDate", order: "desc" });
  assert.equal(query.text.includes(malicious), false); assert.ok(query.values.includes(malicious));
  assert.equal(query.values.filter(value => value === "current").length, 2);
  assert.match(query.text, /NOT IN \('COMPLETED','CANCELLED'\)/);
  assert.match(query.text, /ORDER BY t\."publishDate" DESC/);
  for (const sort of ["dueDate; DROP TABLE tasks", "constructor", "toString"]) assert.throws(() => compactTaskQuery({ sort }));
  assert.throws(() => compactTaskQuery({ order: "desc; SELECT 1" }));
});

test("compact task API authorizes before loading and cannot remove ownership with query parameters", async () => {
  const calls: unknown[] = [];
  const make = (auth: any) => loadRouteModule("app/api/tasks/route.ts", {
    "@/lib/prisma": { prisma: {} }, "@/lib/supabase/get-server-auth": { getServerAuth: async () => auth },
    "@/lib/api-guard": { guardApiRequest }, "@/lib/fast-task-reads": { loadCompactTasks: async (filters: unknown) => { calls.push(filters); return []; } },
  });
  const req = () => new NextRequest("https://app.test/api/tasks?scope=active&view=compact&assigneeId=other&clientId=client&priority=HIGH");
  assert.equal((await make(null).GET(req())).status, 401);
  assert.equal((await make({ ...admin, role: "MEMBER", permissions: {} }).GET(req())).status, 403); assert.equal(calls.length, 0);
  const personal = { ...admin, id: "current", role: "MEMBER", permissions: { "meu-trabalho": "view" } };
  assert.equal((await make(personal).GET(req())).status, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), { status: null, clientId: "client", priority: "HIGH", assigneeId: "other", active: true, sort: "dueDate", order: "asc", restrictedUserId: "current" });
});

test("expanded-project GET keeps project access guard and returns missing-project 404", async () => {
  let calls = 0;
  const make = (auth: any, found: boolean) => loadRouteModule("app/api/projects/[id]/route.ts", {
    "@/lib/supabase/get-server-auth": { getServerAuth: async () => auth }, "@/lib/api-guard": { guardApiRequest },
    "@/lib/fast-task-reads": { loadCompactProjects: async (kind: unknown, id: string) => { ++calls; assert.equal(kind, null); assert.equal(id, "project"); return found ? [{ id, tasks: [], taskOrderVersion: 2 }] : []; } },
  });
  const req = () => new NextRequest("https://app.test/api/projects/project"), context = { params: Promise.resolve({ id: "project" }) };
  assert.equal((await make(null, true).GET(req(), context)).status, 401);
  assert.equal((await make({ ...admin, role: "MEMBER", permissions: {} }, true).GET(req(), context)).status, 403); assert.equal(calls, 0);
  assert.equal((await make(admin, false).GET(req(), context)).status, 404);
  const result = await (await make(admin, true).GET(req(), context)).json(); assert.equal(result.tasksLoaded, true); assert.equal(result.taskOrderVersion, 2);
});

test("project header progress matches loaded tasks and excludes cancelled work", () => {
  const loaded: any = { tasks: [{ status: "COMPLETED" }, { status: "CANCELLED" }, { status: "APPROVED" }] };
  const board: any = { tasks: [], tasksLoaded: false, taskSummary: { allCount: 3, done: 1, total: 2, overdue: 0 } };
  assert.deepEqual(projectTaskProgress(board), projectTaskProgress(loaded));
  assert.deepEqual(projectTaskProgress({ ...board, taskSummary: { allCount: 0, done: 0, total: 0, overdue: 0 } }), { done: 0, total: 0, pct: 0 });
});
