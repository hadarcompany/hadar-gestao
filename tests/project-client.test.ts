import test from "node:test";
import assert from "node:assert/strict";
import { taskClientForProject } from "../lib/project-client";
import { loadRouteModule } from "./helpers/route-module";

test("a project client takes precedence, while projects without a client allow manual selection", async () => {
  let locks = 0;
  const tx = {
    $executeRaw: async () => { locks++; },
    project: { findUniqueOrThrow: async ({ where }: any) => ({ clientId: where.id === "fixed" ? "difepa" : null }) },
  };
  assert.equal(await taskClientForProject(tx as any, "fixed", null), "difepa");
  assert.equal(await taskClientForProject(tx as any, "fixed", "other"), "difepa");
  assert.equal(await taskClientForProject(tx as any, "generic", "other"), "other");
  assert.equal(await taskClientForProject(tx as any, null, "other"), "other");
  assert.equal(locks, 3);
});

function setup() {
  const project = { id: "project", clientId: "difepa", name: "Difepã" };
  let task: any = { id: "t", title: "Criar arte", description: null, status: "PENDING", type: null, labelIds: [], projectId: null, clientId: null, assignees: [] };
  const associated = [{ projectId: "project", clientId: null as string | null }, { projectId: "project", clientId: "difepa" }, { projectId: "another", clientId: null }];
  const tx = {
    $executeRaw: async () => {},
    project: {
      findUniqueOrThrow: async () => ({ ...project, tasks: associated }),
      update: async ({ data }: any) => { Object.assign(project, data); return { ...project, tasks: associated }; },
    },
    task: {
      create: async ({ data }: any) => { task = { ...task, ...data }; return { ...task }; },
      findUniqueOrThrow: async () => ({ ...task }),
      update: async ({ data }: any) => { task = { ...task, ...data }; return { ...task }; },
      updateMany: async ({ where, data }: any) => { for (const row of associated) if (row.projectId === where.projectId) row.clientId = data.clientId; },
    },
  };
  const mocks = {
    "@/lib/prisma": { prisma: { $transaction: async (fn: any) => fn(tx) } },
    "@/lib/supabase/get-server-auth": { getServerAuth: async () => ({ id: "admin", role: "ADMIN" }) },
    "@/lib/api-guard": { guardApiRequest: async () => null },
    "@/lib/media": { withMedia: async (value: any) => value },
    "@/lib/workflows/label-assignment": { labelAssignment: async () => null, labelIdsInput: (value: any) => value, notifyLabelAssignment: async () => {} },
    "@/lib/workflows/new-task-workflow": { newTaskWorkflow: () => null, createTaskWorkflow: async () => {} },
    "@/lib/task-transfer": { TASK_INCLUDE: {} },
    "@/lib/projects-server": { PROJECT_INCLUDE: {}, PROJECT_STATUS_VALUES: ["EM_ANDAMENTO"], withProjectTaskOrder: async (value: any) => value },
  };
  const create = loadRouteModule("app/api/tasks/route.ts", mocks);
  const edit = loadRouteModule("app/api/tasks/[id]/route.ts", mocks);
  const editProject = loadRouteModule("app/api/projects/[id]/route.ts", mocks);
  const request = (url: string, method: string, body: unknown) => new Request("https://test.invalid" + url, { method, body: JSON.stringify(body) });
  return {
    create: (body: unknown) => create.POST(request("/api/tasks", "POST", body)),
    edit: (body: unknown) => edit.PATCH(request("/api/tasks/t", "PATCH", body), { params: Promise.resolve({ id: "t" }) }),
    editProject: (body: unknown) => editProject.PATCH(request("/api/projects/project", "PATCH", body), { params: Promise.resolve({ id: "project" }) }),
    task: () => task, associated,
  };
}

test("creating or assigning a task to a client project automatically saves the linked client", async () => {
  const s = setup();
  const created = await s.create({ title: "Criar arte", projectId: "project", clientId: "other" });
  assert.equal(created.status, 201);
  assert.equal(s.task().clientId, "difepa");
  assert.equal((await s.edit({ clientId: null })).status, 200);
  assert.equal(s.task().clientId, "difepa");
  assert.equal((await s.edit({ projectId: null, clientId: "other" })).status, 200);
  assert.equal(s.task().clientId, "other");
  assert.equal((await s.edit({ projectId: "project" })).status, 200);
  assert.equal(s.task().clientId, "difepa");
});

test("linking or changing a project's client updates its tasks without touching tasks from another project", async () => {
  const s = setup();
  assert.equal((await s.editProject({ clientId: "difepa" })).status, 200);
  assert.deepEqual(s.associated.map(task => task.clientId), ["difepa", "difepa", null]);
  assert.equal((await s.editProject({ clientId: "new" })).status, 200);
  assert.deepEqual(s.associated.map(task => task.clientId), ["new", "new", null]);
  assert.equal((await s.editProject({ clientId: null })).status, 200);
  assert.deepEqual(s.associated.map(task => task.clientId), ["new", "new", null]);
});
