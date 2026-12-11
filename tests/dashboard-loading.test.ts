import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { loadRouteModule } from "./helpers/route-module";
import { readDashboardFinanceResponse } from "../lib/dashboard-response";

function fixture(reconcile = async () => ({ configured: true, checked: 0, updated: 0, failed: 0, remaining: 0 })) {
  const state = { auth: { id: "admin", role: "ADMIN" } as object | null, financialAllowed: true, denied: false, syncCalls: 0, operationQueries: 0, financeQueries: 0, media: null as any };
  const client = { id: "client", name: "Demonstração", renewalDate: new Date("2026-12-15T12:00:00Z") };
  const task = { id: "task", dueDate: new Date("2026-12-09T12:00:00Z"), client, createdBy: { id: "author" }, assignees: [{ user: { id: "assigned" } }] };
  const financeRows = async () => { state.financeQueries++; return []; };
  const { GET } = loadRouteModule("app/api/dashboard/route.ts", {
    "@/lib/supabase/get-server-auth": { getServerAuth: async () => state.auth },
    "@/lib/api-guard": { guardApiRequest: async () => state.denied ? Response.json({ error: "Negado" }, { status: 403 }) : null },
    "@/lib/permissions": { canView: () => state.financialAllowed },
    "@/lib/task-transfer": { TASK_COMPACT_INCLUDE: { compact: true }, TASK_INCLUDE: { full: true } },
    "@/lib/prisma": { prisma: {
      task: {
        count: async () => { state.operationQueries++; return 2; },
        groupBy: async () => { state.operationQueries++; return [{ status: "PENDING", type: "criacao", _count: { _all: 2 } }, { status: "COMPLETED", type: "criacao", _count: { _all: 1 } }]; },
        findMany: async (args: any) => { state.operationQueries++; assert.ok(args.select?.title || args.include?.compact || args.include?.full); return [task]; },
      },
      socialPost: { count: async () => { state.operationQueries++; return 7; } },
      $queryRaw: async () => { state.operationQueries++; return []; },
      client: { findMany: async () => { state.operationQueries++; return [client]; } },
      receivable: { findMany: financeRows, updateMany: async () => { state.financeQueries++; return { count: 0 }; } },
      fixedExpense: { findMany: financeRows }, variableExpense: { findMany: financeRows }, investment: { findMany: financeRows },
    } },
    "@/lib/asaas-reconciliation": { reconcileAsaasCharges: async () => { state.syncCalls++; return reconcile(); } },
    "@/lib/media": { loadMediaIndex: async (ids: any) => { state.media = ids; return {}; }, applyMedia: (data: any) => data },
  });
  const request = (section = "") => new NextRequest(`https://example.test/api/dashboard?from=2026-12-07&to=2026-12-13${section ? `&section=${section}` : ""}`);
  return { state, GET, request };
}

test("operação responde enquanto a conferência do Asaas ainda está pendente, sem consultar finanças", { timeout: 2000 }, async () => {
  let release!: (value: any) => void, entered!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  const wait = new Promise<any>(resolve => { release = resolve; });
  const { state, GET, request } = fixture(async () => { entered(); return wait; });
  let financeReturned = false;
  const finance = GET(request("finance")).then((response: Response) => { financeReturned = true; return response; });
  await started;
  const operation = await GET(request("operation"));
  const body = await operation.json();
  assert.equal(operation.status, 200);
  assert.equal(operation.headers.get("cache-control"), "no-store");
  assert.equal(body.stats.pending, 2);
  assert.equal(body.nextDeliveries.length, 1);
  assert.equal(body.overview.scheduled, 7);
  assert.equal(body.overview.week.total, 3);
  assert.equal(body.overview.week.completed, 1);
  assert.equal(body.financialSummary, null);
  assert.equal(state.financeQueries, 0);
  assert.equal(state.syncCalls, 1, "Somente a requisição financeira inicia conciliação");
  assert.equal(financeReturned, false);
  assert.deepEqual([...state.media.users].sort(), ["assigned", "author"]);
  assert.deepEqual([...state.media.clients], ["client"]);
  const operationQueries = state.operationQueries;
  release({ configured: true, checked: 1, updated: 1, failed: 0, remaining: 0 });
  const response = await finance, financial = await response.json();
  assert.equal(financial.financialSummary.synchronization.checked, 1);
  assert.equal("stats" in financial, false);
  assert.equal(state.operationQueries, operationQueries, "Financeiro não repete as consultas da operação");
});

test("seções mantêm sessão, autorização do dashboard e permissão financeira, recusando valores desconhecidos", async () => {
  const { state, GET, request } = fixture();
  state.auth = null;
  assert.equal((await GET(request("finance"))).status, 401);
  state.auth = { id: "member" };
  state.denied = true;
  assert.equal((await GET(request("operation"))).status, 403);
  state.denied = false; state.financialAllowed = false;
  assert.equal((await GET(request("finance"))).status, 403);
  assert.equal((await GET(request("unknown"))).status, 400);
  assert.equal(state.operationQueries + state.financeQueries + state.syncCalls, 0);
  const permitted = await (await GET(request("operation"))).json();
  assert.equal(permitted.financialSummary, null);
  assert.equal(permitted.overview.scheduled, null);
  assert.equal(state.syncCalls, 0);
});

test("requisição completa anterior permanece compatível e continua conferindo o Asaas", async () => {
  const { state, GET, request } = fixture();
  const body = await (await GET(request())).json();
  assert.equal(state.syncCalls, 1);
  assert.equal(body.stats.pending, 2);
  assert.equal(body.nextDeliveries.length, 1);
  assert.equal(body.upcomingRenewals.length, 1);
  assert.equal(body.financialSummary.result, 0);
  assert.deepEqual(body.financialSummary.upcomingCharges, []);
});

test("leitura financeira separada rejeita falhas e respostas incompletas sem revelar o corpo do servidor", async () => {
  for (const value of [null, 3, {}, { financialSummary: {} }, { financialSummary: { overdueClients: [] } }]) {
    await assert.rejects(readDashboardFinanceResponse(Response.json(value)), /resposta incompleta/);
  }
  await assert.rejects(readDashboardFinanceResponse(Response.json({ secret: "internal" }, { status: 500 })), /Não foi possível atualizar/);
  await assert.rejects(readDashboardFinanceResponse(Response.json({}, { status: 403 })), /permissão/);
  const valid = { financialSummary: { overdueClients: [], upcomingCharges: [] } };
  assert.deepEqual(await readDashboardFinanceResponse(Response.json(valid)), valid);
});
