import test from "node:test";
import assert from "node:assert/strict";
import { loadRouteModule } from "./helpers/route-module";
import { EMPTY_OPERATION_FIELDS, selectedChannels, safeOperationLink } from "../lib/client-operations";

function setup() {
  let saved: any = null, cycle = "2026-12-07", cycleCalls = 0;
  const reviews = new Map<string, any>();
  const auth = { id: "operator", role: "ADMIN", name: "Operador de teste" };
  const tx = {
    $executeRaw: async () => {},
    client: { findUniqueOrThrow: async () => ({ id: "client", name: "Cliente exemplo" }) },
    clientOperations: {
      findUnique: async () => saved,
      upsert: async ({ create, update }: any) => {
        saved = saved ? { ...saved, ...update, version: saved.version + 1 } : { checkedCycle: null, checkedAt: null, checkedBy: null, ...create };
        saved.updatedAt = new Date(); return saved;
      },
    },
    clientOperationReview: { upsert: async ({ create, update }: any) => {
      const key = create.clientId + ":" + create.cycle; reviews.set(key, { ...reviews.get(key), ...create, ...update });
    } },
  };
  const route = loadRouteModule("app/api/clients/operations/route.ts", {
    "@/lib/prisma": { prisma: { ...tx, $transaction: async (fn: any) => fn(tx),
      client: { ...tx.client, findMany: async () => [{ id: "client", name: "Cliente exemplo", operations: saved, services: [], _count: { documents: 2 }, receivables: [] }] },
      workflowSetting: { findUnique: async () => null },
    } },
    "@/lib/workflows/schedule": { reviewCycle: () => { ++cycleCalls; return cycle; } },
    "@/lib/workflows/http": {
      workflowAuth: async () => ({ auth }),
      workflowError: (e: Error) => Response.json({ error: e.message }, { status: 400 }),
      text: (v: unknown, max: number, required = false) => { if (v == null && !required) return ""; if (typeof v !== "string" || v.length > max || required && !v.trim()) throw Error("Campo inválido"); return v.trim(); },
    },
  });
  return {
    patch: async (body: unknown) => route.PATCH(new Request("https://test.invalid/api/clients/operations", { method: "PATCH", body: JSON.stringify(body) })),
    get: async () => (await route.GET(new Request("https://test.invalid/api/clients/operations"))).json(),
    reviews, current: () => saved, setCycle: (value: string) => { cycle = value; }, cycleCalls: () => cycleCalls,
  };
}

test("saving fields and explicitly completing a conference are separate; completion persists through reload", async () => {
  const s = setup();
  let response = await s.patch({ clientId: "client", version: 0, fields: { observation: "Conferência em andamento", channels: "META, Google Ads" } });
  assert.equal(response.status, 200);
  let result = await response.json(); assert.equal(result.checkedCycle, null); assert.equal(s.reviews.size, 0);
  response = await s.patch({ clientId: "client", version: result.version, checked: true });
  assert.equal(response.status, 200); result = await response.json();
  assert.equal(result.checkedCycle, "2026-12-07"); assert.equal(result.cycle, result.checkedCycle);
  assert.equal(result.checkedBy, "Operador de teste"); assert.equal(result.fields.observation, "Conferência em andamento");
  assert.equal(result.fields.channels, "META, Google Ads"); assert.equal(s.reviews.size, 1);
  const reloaded = await s.get(); assert.equal(reloaded.clients[0].operations.checkedCycle, reloaded.cycle);
  assert.equal(reloaded.clients[0]._count.documents, 2);
  assert.equal(s.reviews.values().next().value.snapshot.channels, "META, Google Ads");
});

test("save and check is atomic, uses one cycle, preserves confirmation on later cell edits and avoids duplicate history", async () => {
  const s = setup();
  let r = await s.patch({ clientId: "client", version: 0, fields: { budgetCents: 10001, paymentMethod: "pix" }, checked: true });
  assert.equal(r.status, 200); let data = await r.json(); assert.equal(s.cycleCalls(), 1);
  r = await s.patch({ clientId: "client", version: data.version, fields: { temperature: "bom" } });
  data = await r.json(); assert.equal(data.fields.budgetCents, 10001); assert.equal(data.fields.paymentMethod, "pix");
  assert.equal(data.checkedCycle, "2026-12-07");
  r = await s.patch({ clientId: "client", version: data.version, checked: true }); data = await r.json();
  assert.equal(s.reviews.size, 1);
  r = await s.patch({ clientId: "client", version: data.version, checked: false }); data = await r.json();
  assert.equal(data.checkedCycle, null); assert.equal(data.fields.budgetCents, 10001); assert.equal(s.reviews.size, 1);
});

test("next cycle is pending without deleting previous history; stale writes cannot overwrite confirmation", async () => {
  const s = setup();
  await s.patch({ clientId: "client", version: 0, fields: {}, checked: true });
  assert.equal((await s.patch({ clientId: "client", version: 0, checked: false })).status, 400);
  assert.equal(s.current().checkedCycle, "2026-12-07");
  s.setCycle("2026-12-09"); const next = await s.get();
  assert.notEqual(next.clients[0].operations.checkedCycle, next.cycle); assert.equal(s.reviews.size, 1);
  await s.patch({ clientId: "client", version: 1, checked: true }); assert.equal(s.reviews.size, 2);
});

test("new links and imported metadata survive older clients and check-only writes; invalid links and amounts are rejected", async () => {
  const s = setup();
  let response = await s.patch({ clientId: "client", version: 0, fields: { mentalMapUrl: "https://example.com/map", googleBusinessUrl: "https://maps.google.com/", imported: { source: "monday" } } });
  assert.equal(response.status, 200);
  const previous = await response.json();
  response = await s.patch({ clientId: "client", version: previous.version, fields: { observation: "Novo texto" } });
  const result = await response.json(); assert.equal(result.fields.mentalMapUrl, "https://example.com/map");
  assert.equal(result.fields.googleBusinessUrl, "https://maps.google.com/"); assert.deepEqual(result.fields.imported, { source: "monday" });
  for (const fields of [{ budgetCents: -1 }, { budgetCents: 0.5 }, { budgetCents: null }, { creditDueDay: 32 }, { mentalMapUrl: "javascript:alert(1)" }, { googleBusinessUrl: "https://user:secret@example.com/" }]) {
    assert.equal((await s.patch({ clientId: "client", version: result.version, fields })).status, 400);
    assert.equal(s.current().version, result.version);
  }
  assert.equal((await s.patch({ clientId: "client", version: -1, fields: {} })).status, 400);
});

test("channel choices normalize legacy names, keep custom values and allow multiple destinations", () => {
  assert.deepEqual(selectedChannels("Meta e Google"), ["META", "Google Ads"]);
  assert.deepEqual(selectedChannels("META, Google Ads; Canal próprio; meta"), ["META", "Google Ads", "Canal próprio"]);
  assert.deepEqual(selectedChannels(""), []);
  assert.equal(safeOperationLink("javascript:alert(1)"), null);
  assert.equal(safeOperationLink("https://example.com/"), "https://example.com/");
  assert.equal(EMPTY_OPERATION_FIELDS.budgetCents, 0);
});
