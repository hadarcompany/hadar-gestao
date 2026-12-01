import test from "node:test";
import assert from "node:assert/strict";
import { atLocal, reviewCycle, parseRecurrence, nextOccurrence } from "../lib/workflows/schedule";
import { selectCustomer } from "../lib/workflows/asaas-customer";
import { guardApiRequest } from "../lib/api-guard";
import { loadRouteModule } from "./helpers/route-module";
test("review cycles reset on Monday/Wednesday/Friday in Brasilia, retaining Friday over the weekend", () => {
  for (const [at, cycle] of [["2026-12-01T02:59:59Z", "2026-11-30"], ["2026-12-02T03:00:00Z", "2026-12-02"], ["2026-12-06T18:00:00Z", "2026-12-04"], ["2026-12-07T03:00:00Z", "2026-12-07"]]) assert.equal(reviewCycle(new Date(at)), cycle);
  assert.equal(atLocal("2026-12-01", "09:00").toISOString(), "2026-12-01T12:00:00.000Z");
});
test("monthly 29/30/31 coalesce into one month-end occurrence; leap years and year rollover", () => {
  const rule = parseRecurrence({ mode: "monthly", days: [29, 30, 31], time: "09:00" })!;
  assert.equal(nextOccurrence(rule, new Date("2027-02-01T00:00:00Z"))?.toISOString(), "2027-02-28T12:00:00.000Z");
  assert.equal(nextOccurrence(rule, new Date("2028-02-01T00:00:00Z"))?.toISOString(), "2028-02-29T12:00:00.000Z");
  assert.equal(nextOccurrence({ ...rule, days: [1] }, new Date("2026-12-31T23:59:59Z"))?.toISOString(), "2027-01-01T12:00:00.000Z");
});
test("fixed weekly schedules, final date, pauseable indefinite schedules and completion-based intervals", () => {
  const weekly = parseRecurrence({ mode: "weekly", days: [1, 3, 5], time: "10:00", endDate: "2026-12-04" })!;
  assert.equal(nextOccurrence(weekly, new Date("2026-12-02T12:59:59Z"))?.toISOString(), "2026-12-02T13:00:00.000Z");
  assert.equal(nextOccurrence(weekly, new Date("2026-12-04T13:00:00Z")), null);
  const after = parseRecurrence({ mode: "afterCompletion", intervalDays: 7, time: "08:30" })!;
  assert.equal(nextOccurrence(after, new Date()), null);
  assert.equal(nextOccurrence(after, new Date(), new Date("2026-12-01T15:00:00Z"))?.toISOString(), "2026-12-08T11:30:00.000Z");
  for (const bad of [{ mode: "weekly", days: [] }, { mode: "monthly", days: [32] }, { mode: "afterCompletion", intervalDays: 0 }, { mode: "weekly", days: [1.5] }, { mode: "weekly", days: [1], time: "25:01" }]) assert.throws(() => parseRecurrence(bad));
});
test("Asaas matches only reliable identifiers, refuses ambiguous and foreign links", () => {
  const client = { id: "local", cpfCnpj: "12345678901", email: "test@example.invalid" };
  assert.equal(selectCustomer(client, [{ id: "remote", name: "Same", cpfCnpj: "123.456.789-01" }])?.id, "remote");
  assert.equal(selectCustomer(client, [{ id: "remote", name: "Same" }]), null);
  assert.throws(() => selectCustomer(client, [{ id: "a", name: "Same", cpfCnpj: client.cpfCnpj }, { id: "b", name: "Same", cpfCnpj: client.cpfCnpj }]));
  assert.throws(() => selectCustomer(client, [{ id: "a", name: "Same", cpfCnpj: client.cpfCnpj, externalReference: "another-client" }]));
});
test("new API authorization does not depend on middleware, nor on stale role metadata", async () => {
  const route = loadRouteModule("lib/workflows/http.ts", { "@/lib/supabase/get-server-auth": { getServerAuth: async () => null }, "@/lib/api-guard": { guardApiRequest } });
  assert.equal((await route.workflowAuth(new Request("https://test.invalid/api/clients/operations"), "/api/clients/operations")).response.status, 401);
  const member = { id: "member", role: "MEMBER", name: "Member", permissions: { clientes: "view" } };
  const readOnly = loadRouteModule("lib/workflows/http.ts", { "@/lib/supabase/get-server-auth": { getServerAuth: async () => member }, "@/lib/api-guard": { guardApiRequest } });
  assert.equal((await readOnly.workflowAuth(new Request("https://test.invalid/api/clients/operations", { method: "PATCH" }), "/api/clients/operations")).response.status, 403);
  assert.equal((await readOnly.workflowAuth(new Request("https://test.invalid/api/clients/operations"), "/api/clients/operations")).auth.id, "member");
});
