import test from "node:test";
import assert from "node:assert/strict";
import { loadRouteModule } from "./helpers/route-module";
import {
  currentSlot, isSlotDate, normalizeEntryValues, normalizeMetrics, normalizeProfile, parseLocaleNumber,
  pendingSlots, presetMetrics, requiredSlots, trafficNotificationHref, weekSlots,
} from "../lib/traffic/metrics";
import { analyzeEntry, effectiveValues, renewalMessage, weeklyMessage, whatsappLink } from "../lib/traffic/analysis";

// 2026-12-15 is a Tuesday, 2026-12-18 a Friday.
test("Tuesday/Friday checkpoints, current slot and pending slots respect the status date", () => {
  assert.deepEqual(weekSlots("2026-12-16"), ["2026-12-15", "2026-12-18"]);
  assert.deepEqual(weekSlots("2026-12-20"), ["2026-12-15", "2026-12-18"]); // Sunday stays in the same week
  assert.equal(currentSlot("2026-12-14"), "2026-12-11"); // Monday → last Friday
  assert.equal(currentSlot("2026-12-16"), "2026-12-15");
  assert.equal(currentSlot("2026-12-19"), "2026-12-18");
  assert.ok(isSlotDate("2026-12-15") && isSlotDate("2026-12-18") && !isSlotDate("2026-12-16") && !isSlotDate("2026-02-31"));
  assert.deepEqual(requiredSlots("2026-12-16", null), ["2026-12-08", "2026-12-11", "2026-12-15"]);
  assert.deepEqual(requiredSlots("2026-12-16", "2026-12-12"), ["2026-12-15"]);
  assert.deepEqual(pendingSlots("2026-12-18", "2026-12-01", ["2026-12-08", "2026-12-15"]), ["2026-12-11", "2026-12-18"]);
});

test("metric tables are validated per client and entries keep only known numbers", () => {
  const metrics = normalizeMetrics([
    { kind: "spend", label: "", target: null },
    { kind: "cpc", label: "CPC do link", target: "1.2" },
    { kind: "custom", id: "custom_abc123", label: "Agendamentos", unit: "number", direction: "higher", target: 10 },
  ]);
  assert.equal(metrics[0].label, "Valor investido");
  assert.equal(metrics[1].label, "CPC do link"); assert.equal(metrics[1].target, 1.2); assert.equal(metrics[1].unit, "currency");
  assert.throws(() => normalizeMetrics([{ kind: "spend" }, { kind: "spend" }]), /duas vezes/);
  assert.throws(() => normalizeMetrics([{ kind: "unknown" }]), /desconhecida/);
  assert.throws(() => normalizeMetrics([{ kind: "custom", id: "../x", label: "X", unit: "number" }]), /Identificador/);
  assert.deepEqual(normalizeEntryValues({ spend: "350,5", cpc: "", custom_abc123: 4, hacked: 9 }, metrics), { spend: 350.5, custom_abc123: 4 });
  assert.throws(() => normalizeEntryValues({ spend: -1 }, metrics), /inválido/);
});

test("inactive traffic requires a reason and owners must exist", () => {
  assert.throws(() => normalizeProfile({ status: "inativo", metrics: [] }), /motivo/);
  const profile = normalizeProfile({ status: "inativo", inactiveReason: "sem_saldo", objective: "whatsapp", metrics: [] });
  assert.equal(profile.inactiveReason, "sem_saldo");
  assert.equal(normalizeProfile({ status: "ativo", inactiveReason: "sem_saldo", metrics: [] }).inactiveReason, "");
  assert.throws(() => normalizeProfile({ status: "ativo", ownerId: "ghost", metrics: [] }, new Set(["real"])), /Responsável/);
});

test("numbers copied from the Ads Manager in Brazilian format are understood", () => {
  assert.equal(parseLocaleNumber("1.234,56"), 1234.56);
  assert.equal(parseLocaleNumber("R$ 12,50"), 12.5);
  assert.equal(parseLocaleNumber("12.345"), 12345);
  assert.equal(parseLocaleNumber("1.5"), 1.5);
  assert.equal(parseLocaleNumber("2,3%"), 2.3);
  assert.equal(parseLocaleNumber(""), null);
  assert.ok(Number.isNaN(parseLocaleNumber("abc")));
});

test("derived metrics are calculated when left blank but never override typed values", () => {
  const metrics = presetMetrics("whatsapp");
  const values = effectiveValues(metrics, { spend: 300, impressions: 20000, reach: 8000, clicks: 400, conversations: 40, cpc: 0.9 });
  assert.equal(values.ctr, 2);
  assert.equal(values.cpm, 15);
  assert.equal(values.frequency, 2.5);
  assert.equal(values.cpc, 0.9); // typed value wins over 300/400
  assert.equal(values.costPerConversation, 7.5);
  assert.equal(values.conversionRate, 10);
});

test("cheap clicks with poor conversion point to the destination, not the creative", () => {
  const metrics = presetMetrics("whatsapp");
  const result = analyzeEntry(metrics, { spend: 300, impressions: 20000, reach: 9000, clicks: 400, conversations: 20 }, "whatsapp");
  const insight = result.insights.find(item => item.title === "O criativo atrai, mas o destino não converte");
  assert.ok(insight, JSON.stringify(result.insights));
  assert.match(insight!.detail, /WhatsApp/);
  assert.ok(result.score !== null && result.score < 80);
});

test("weak CTR with cheap auction blames the creative; healthy campaigns are recognised", () => {
  const metrics = presetMetrics("formulario");
  const weak = analyzeEntry(metrics, { spend: 200, impressions: 25000, clicks: 100, leads: 12 }, "formulario");
  assert.ok(weak.insights.some(item => item.title === "O criativo não está chamando atenção"));
  const healthy = analyzeEntry(metrics, { spend: 200, impressions: 12000, reach: 7000, clicks: 240, leads: 36 }, "formulario");
  assert.equal(healthy.level, "otimo");
  assert.ok(healthy.insights.some(item => item.title === "Campanha saudável"));
});

test("targets replace market references and trends compare with the previous checkpoint", () => {
  const metrics = normalizeMetrics([{ kind: "spend" }, { kind: "conversations" }, { kind: "costPerConversation", target: 5 }]);
  const result = analyzeEntry(metrics, { spend: 400, conversations: 50 }, "whatsapp", { spend: 300, conversations: 60 });
  const cost = result.signals.find(signal => signal.kind === "costPerConversation")!;
  assert.equal(cost.reference, "meta R$ 5,00");
  assert.equal(cost.grade, 0); // R$ 8 against a R$ 5 target
  assert.ok(result.insights.some(item => item.title === "Custo por resultado subiu"));
});

test("Friday message lists the client's metrics with week-over-week changes; renewal text is ready to send", () => {
  const metrics = normalizeMetrics([{ kind: "spend" }, { kind: "conversations" }, { kind: "costPerConversation" }]);
  const text = weeklyMessage({ clientName: "Padaria Sol", metrics, entry: { spend: 300, conversations: 60 }, previous: { spend: 300, conversations: 40 }, objective: "whatsapp", periodLabel: "semana até 18/12" });
  assert.match(text, /Padaria Sol/);
  assert.match(text, /Conversas iniciadas \(WhatsApp\): 60 \(▲ 50%, melhor/);
  assert.match(text, /Custo por conversa: R\$\s5,00 \(▼ 33%, melhor/);
  assert.match(text, /Valor investido: R\$\s300,00 \(estável\)/);
  assert.match(renewalMessage("Padaria Sol", "sem_saldo"), /saldo da conta de anúncios acabou/);
  assert.match(renewalMessage("Padaria Sol", "falha_pagamento"), /não foi aprovado/);
  assert.equal(whatsappLink("(17) 99123-4567", "Oi")?.startsWith("https://wa.me/5517991234567?text=Oi"), true);
  assert.equal(whatsappLink("123", "Oi"), null);
});

test("traffic notifications open the client's follow-up screen", () => {
  assert.equal(trafficNotificationHref("traffic-slot:cl_1:2026-12-15:u1"), "/clientes?view=traffic&client=cl_1");
  assert.equal(trafficNotificationHref("traffic-renewal:cl_1:sem_saldo:2026-12-15:u1"), "/clientes?view=traffic&client=cl_1");
  assert.equal(trafficNotificationHref("task-overdue:x:y"), null);
});

test("client-care routes do not exist outside the Hadar instance", async () => {
  const previous = process.env.INSTANCE_BRAND;
  try {
    process.env.INSTANCE_BRAND = "insider";
    const touched: string[] = [];
    const prisma = new Proxy({}, { get: (_target, key) => { touched.push(String(key)); throw new Error("database must not be used"); } });
    const mocks = {
      "@/lib/prisma": { prisma },
      "@/lib/workflows/http": { workflowAuth: async () => { touched.push("auth"); return { auth: { id: "u", role: "ADMIN" } }; }, workflowError: () => Response.json({}, { status: 400 }), text: String },
    };
    const list = loadRouteModule("app/api/clients/care/route.ts", mocks);
    const detail = loadRouteModule("app/api/clients/care/[clientId]/route.ts", mocks);
    const context = { params: Promise.resolve({ clientId: "c" }) };
    assert.equal((await list.GET(new Request("https://test.invalid/api/clients/care"))).status, 404);
    assert.equal((await detail.GET(new Request("https://test.invalid/api/clients/care/c"), context)).status, 404);
    assert.equal((await detail.PATCH(new Request("https://test.invalid/api/clients/care/c", { method: "PATCH", body: "{}" }), context)).status, 404);
    assert.deepEqual(touched, []);
  } finally {
    if (previous === undefined) delete process.env.INSTANCE_BRAND; else process.env.INSTANCE_BRAND = previous;
  }
});
