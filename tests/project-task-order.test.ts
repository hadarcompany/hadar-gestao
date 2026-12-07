import test from "node:test";
import assert from "node:assert/strict";
import { loadRouteModule } from "./helpers/route-module";
import { moveProjectTask, orderProjectTasks, readProjectTaskOrder, projectTaskOrderKey } from "../lib/project-task-order";
import { guardApiRequest } from "../lib/api-guard";
import type { AuthUser } from "../types/auth";

function setup() {
  const settings = new Map<string, any>();
  const projects: Record<string, string[]> = { first: ["a", "b", "c"], second: ["d", "e"] };
  let auth: AuthUser | null = { id: "admin", name: "Admin", email: "admin@example.invalid", role: "ADMIN", image: null, permissions: null };
  const db = {
    $executeRaw: async () => {},
    project: { findUniqueOrThrow: async ({ where }: any) => { if (!projects[where.id]) throw Object.assign(new Error("Missing"), { code: "P2025" }); return { tasks: projects[where.id].map(id => ({ id })) }; } },
    workflowSetting: {
      findUnique: async ({ where }: any) => settings.has(where.key) ? { key: where.key, value: settings.get(where.key) } : null,
      findMany: async ({ where }: any) => where.key.in.filter((key: string) => settings.has(key)).map((key: string) => ({ key, value: settings.get(key) })),
      upsert: async ({ where, create, update }: any) => { settings.set(where.key, settings.has(where.key) ? update.value : create.value); },
    },
  };
  const prisma = { ...db, $transaction: async (fn: any) => fn(db) };
  const route = loadRouteModule("app/api/projects/[id]/task-order/route.ts", {
    "@/lib/prisma": { prisma },
    "@/lib/workflows/http": {
      workflowAuth: async (req: Request, route: string) => { if (!auth) return { response: Response.json({ error: "Unauthorized" }, { status: 401 }) }; const denied = await guardApiRequest(auth, req, route, undefined, prisma as any); return denied ? { response: denied } : { auth }; },
      workflowError: (error: any) => Response.json({ error: error.message }, { status: error.code === "P2025" ? 404 : 400 }),
    },
  });
  const reader = loadRouteModule("lib/projects-server.ts", { "@/lib/prisma": { prisma } });
  const patch = (project: string, taskIds: unknown, version: unknown = 0, origin = "https://test.invalid") => route.PATCH(new Request(origin + "/api/projects/" + project + "/task-order", { method: "PATCH", headers: { origin, "Content-Type": "application/json" }, body: JSON.stringify({ taskIds, version }) }), { params: Promise.resolve({ id: project }) });
  return { patch, settings, projects, read: reader.withProjectTaskOrder, setAuth: (value: AuthUser | null) => { auth = value; } };
}

test("moving one task up, down, first or last keeps every id exactly once", () => {
  assert.deepEqual(moveProjectTask(["a", "b", "c"], "a", 2), ["b", "c", "a"]);
  assert.deepEqual(moveProjectTask(["a", "b", "c"], "c", 0), ["c", "a", "b"]);
  assert.deepEqual(moveProjectTask(["a", "b", "c"], "b", -1), ["b", "a", "c"]);
  assert.deepEqual(moveProjectTask(["a", "b", "c"], "x", 1), ["a", "b", "c"]);
});
test("manual order survives reload, stays scoped to its project, and preserves full task data", async () => {
  const s = setup();
  const response = await s.patch("first", ["c", "a", "b"]); assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { taskIds: ["c", "a", "b"], version: 1 });
  const original = [
    { id: "first", tasks: [{ id: "a", title: "A", priority: "HIGH" }, { id: "b", title: "B" }, { id: "c", title: "C" }] },
    { id: "second", tasks: [{ id: "d", title: "D" }, { id: "e", title: "E" }] },
  ];
  const read = await s.read(original);
  assert.deepEqual(read[0].tasks.map((x: any) => x.id), ["c", "a", "b"]); assert.equal(read[0].taskOrderVersion, 1);
  assert.equal(read[0].tasks[1].priority, "HIGH"); assert.deepEqual(read[1].tasks, original[1].tasks);
  assert.equal(read[1].taskOrderVersion, 0); assert.equal(s.settings.size, 1);
  assert.deepEqual(original[0].tasks.map(x => x.id), ["a", "b", "c"]);
});
test("duplicate, missing, foreign and invalid ids are rejected without overwriting order", async () => {
  const s = setup();
  for (const ids of [["a", "a", "b"], ["a", "b"], ["a", "b", "d"], ["a", "b", null], "a,b,c"]) {
    assert.ok([400, 409].includes((await s.patch("first", ids)).status)); assert.equal(s.settings.size, 0);
  }
  assert.equal((await s.patch("missing", [])).status, 404);
  assert.equal((await s.patch("first", ["a", "b", "c"], "0")).status, 400);
});
test("stale reorders and task membership changes produce conflicts; no dates, assignments or tasks are written", async () => {
  const s = setup();
  await s.patch("first", ["c", "b", "a"]);
  assert.equal((await s.patch("first", ["b", "a", "c"])).status, 409);
  assert.deepEqual(s.settings.get(projectTaskOrderKey("first")).taskIds, ["c", "b", "a"]);
  s.projects.first.push("new");
  assert.equal((await s.patch("first", ["c", "b", "a"], 1)).status, 409);
  assert.deepEqual(s.projects.first, ["a", "b", "c", "new"]);
});
test("removed tasks disappear and new tasks append without disturbing manual order", () => {
  assert.deepEqual(orderProjectTasks([{ id: "a" }, { id: "new" }, { id: "c" }], { taskIds: ["c", "gone", "a", "c"] }).map(x => x.id), ["c", "a", "new"]);
  assert.deepEqual(readProjectTaskOrder(null), { taskIds: [], version: 0 });
});
test("read-only, client-only editors, and foreign origins cannot reorder project tasks", async () => {
  const s = setup();
  s.setAuth(null); assert.equal((await s.patch("first", ["a", "b", "c"])).status, 401);
  s.setAuth({ id: "reader", name: "Reader", email: "reader@example.invalid", role: "MEMBER", image: null, permissions: { tarefas: "view", clientes: "edit" } });
  assert.equal((await s.patch("first", ["a", "b", "c"])).status, 403);
  s.setAuth({ id: "editor", name: "Editor", email: "editor@example.invalid", role: "MEMBER", image: null, permissions: { tarefas: "edit" } });
  const forged = new Request("https://test.invalid/api/projects/first/task-order", { method: "PATCH", headers: { origin: "https://attacker.invalid" }, body: JSON.stringify({ taskIds: ["a", "b", "c"], version: 0 }) });
  assert.equal((await guardApiRequest({ id: "editor", name: "Editor", email: "e@example.invalid", role: "MEMBER", image: null, permissions: { tarefas: "edit" } }, forged, "/api/projects/[id]/task-order"))?.status, 403);
  assert.equal((await s.patch("first", ["b", "a", "c"])).status, 200);
});
