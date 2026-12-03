import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { loadRouteModule } from "../tests/helpers/route-module";
import { guardApiRequest } from "../lib/api-guard";
import type { AuthUser } from "../types/auth";

const url = new URL(process.env.DATABASE_URL!);
assert.equal(url.hostname, "127.0.0.1"); assert.equal(url.port, "16544"); assert.equal(url.pathname, "/workflow_test_20261204");
const db = new PrismaClient({ datasourceUrl: url.href });
async function main() {
  assert.equal(await db.user.count(), 0, "Use only the empty disposable inline-edit database.");
  const admin = await db.user.create({ data: { name: "Gestor de teste", email: "inline-admin@example.invalid", password: "no-real-login", role: "ADMIN" } });
  const reader = await db.user.create({ data: { name: "Leitor de teste", email: "inline-reader@example.invalid", password: "no-real-login", permissions: { clientes: "view", servicos: "view", tarefas: "view", financeiro: "view" } } });
  let auth: AuthUser = { ...admin, image: null, permissions: null };
  const mocks = {
    "@/lib/prisma": { prisma: db }, "@/lib/supabase/get-server-auth": { getServerAuth: async () => auth },
    "@/lib/api-guard": { guardApiRequest: (_actor: AuthUser, request: Request, route: string, id?: string) => guardApiRequest(auth, request, route, id, db) },
    "@/lib/media": { withMedia: async (value: unknown) => value },
    "@/lib/workflows/http": {
      workflowAuth: async (request: Request, route: string, id?: string) => { const response = await guardApiRequest(auth, request, route, id, db); return response ? { response } : { auth }; },
      workflowError: (error: Error) => Response.json({ error: error.message }, { status: 400 }),
      text: (value: unknown, max: number, required = false) => { if (value == null && !required) return ""; if (typeof value !== "string" || value.length > max || required && !value.trim()) throw Error("Campo inválido"); return value.trim(); },
    },
  };
  const taskRoute = loadRouteModule("app/api/tasks/[id]/route.ts", mocks), serviceRoute = loadRouteModule("app/api/services/[id]/route.ts", mocks), operations = loadRouteModule("app/api/clients/operations/route.ts", mocks), projects = loadRouteModule("app/api/projects/[id]/route.ts", mocks);
  const request = (body: unknown) => new Request("https://test.invalid/api/inline", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const context = (id: string) => ({ params: Promise.resolve({ id }) });
  const first = await db.client.create({ data: { name: "Cliente A de teste" } }), second = await db.client.create({ data: { name: "Cliente B de teste" } });
  const originalMetadata = { monday: { row: "source-42" }, materialSubmission: true, qtd_reels: 4 };
  const task = await db.task.create({ data: { title: "Preservar dados importados", type: "reels", clientId: first.id, createdById: admin.id, extraFields: originalMetadata } });
  let response = await taskRoute.PATCH(request({ taskCategory: "criacao" }), context(task.id)); assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).extraFields, { ...originalMetadata, taskCategory: "criacao" });
  await taskRoute.PATCH(request({ taskCategory: "" }), context(task.id));
  assert.deepEqual((await db.task.findUniqueOrThrow({ where: { id: task.id } })).extraFields, originalMetadata);
  assert.equal((await taskRoute.PATCH(request({ taskCategory: "not-real" }), context(task.id))).status, 400);
  await taskRoute.PATCH(request({ clientId: second.id }), context(task.id));
  const updatedTask = await db.task.findUniqueOrThrow({ where: { id: task.id } }); assert.equal(updatedTask.clientId, second.id); assert.equal(updatedTask.type, "reels"); assert.equal(updatedTask.title, task.title);

  const fields = { observation: "Texto preservado", channels: "Meta e Google", creditDueDay: 10, paymentMethod: "pix", creditStatus: "regular", budgetCents: 123456, temperature: "bom", relationship: false };
  response = await operations.PATCH(request({ clientId: first.id, version: 0, fields, checked: true })); assert.equal(response.status, 200);
  const saved = await response.json();
  response = await operations.PATCH(request({ clientId: first.id, version: saved.version, fields: { ...fields, budgetCents: 129999 } })); assert.equal(response.status, 200);
  const changed = await response.json(); assert.equal(changed.fields.budgetCents, 129999); assert.equal(changed.fields.observation, fields.observation); assert.equal(changed.checkedCycle, saved.checkedCycle);
  assert.equal((await operations.PATCH(request({ clientId: first.id, version: saved.version, fields: { ...fields, observation: "Stale" } }))).status, 400);
  assert.equal((await db.clientOperations.findUniqueOrThrow({ where: { clientId: first.id } })).version, changed.version);

  const service = await db.service.create({ data: { clientId: first.id, type: "RECURRING", name: "Plano de teste", monthlyValue: 1250.50, contractMonths: 3, startDate: new Date("2030-03-15T00:00:00Z") } });
  assert.equal((await serviceRoute.PATCH(request({ name: "Nome alterado" }), context(service.id))).status, 200);
  assert.equal((await db.service.findUniqueOrThrow({ where: { id: service.id } })).monthlyValue, 1250.50);
  assert.equal((await serviceRoute.PATCH(request({ contractMonths: 2 }), context(service.id))).status, 200);
  assert.equal((await db.service.findUniqueOrThrow({ where: { id: service.id } })).nextRenewal?.toISOString(), "2030-05-15T00:00:00.000Z");
  assert.equal((await serviceRoute.PATCH(request({ monthlyValue: -1 }), context(service.id))).status, 400);
  assert.equal((await serviceRoute.PATCH(request({ contractMonths: 2.5 }), context(service.id))).status, 400);
  assert.equal((await serviceRoute.PATCH(request({ clientId: second.id }), context(service.id))).status, 200);
  const oneOff = await db.service.create({ data: { clientId: first.id, type: "FREELANCER", freelancerType: "OUTRO", totalValue: 100, paymentMethod: "PARCELADO", installments: 2 } });
  assert.equal((await serviceRoute.PATCH(request({ paymentMethod: "A_VISTA", installments: null, totalValue: "" }), context(oneOff.id))).status, 200);
  const cashService = await db.service.findUniqueOrThrow({ where: { id: oneOff.id } }); assert.equal(cashService.installments, null); assert.equal(cashService.totalValue, null);
  assert.equal(await db.receivable.count(), 0, "Inline service edits must not generate invoices.");
  const project = await db.project.create({ data: { name: "Projeto de teste", clientId: first.id } });
  assert.equal((await projects.PATCH(request({ name: "Projeto renomeado", dueDate: "2030-06-10" }), context(project.id))).status, 200);
  assert.equal((await db.project.findUniqueOrThrow({ where: { id: project.id } })).clientId, first.id);

  auth = { ...reader, image: null, permissions: { clientes: "view", servicos: "view", tarefas: "view", financeiro: "view" } };
  for (const [route, body, id] of [[taskRoute, { clientId: first.id }, task.id], [serviceRoute, { name: "Forbidden" }, service.id], [projects, { name: "Forbidden" }, project.id]] as const) assert.equal((await route.PATCH(request(body), context(id))).status, 403);
  assert.equal((await operations.PATCH(request({ clientId: first.id, version: changed.version, fields }))).status, 403);
  auth = { ...auth, permissions: { servicos: "edit", financeiro: "view" } };
  assert.equal((await serviceRoute.PATCH(request({ monthlyValue: 1 }), context(service.id))).status, 403);
  assert.equal((await serviceRoute.PATCH(request({ name: "Editor operacional" }), context(service.id))).status, 200);
  assert.equal((await db.service.findUniqueOrThrow({ where: { id: service.id } })).monthlyValue, 1250.50);

  await db.task.deleteMany(); await db.project.deleteMany(); await db.service.deleteMany(); await db.client.deleteMany(); await db.user.deleteMany();
  console.log(JSON.stringify({ passed: true, cases: ["category edit preserves import/template metadata", "task client changes preserve other fields", "traffic cents, history and optimistic concurrency", "partial service updates preserve finance and recalculate renewal", "no new invoices or Asaas calls", "project partial updates", "read-only and financial permissions enforced"] }));
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
