import test from "node:test";
import assert from "node:assert/strict";
import { loadRouteModule } from "./helpers/route-module";
import {
  currentSlot, isSlotDate, normalizeCampaigns, normalizeEntryValues, normalizeMetrics, normalizeProfile, parseLocaleNumber,
  metricsMismatch, pendingSlots, presetMetrics, readCampaigns, retargetMetrics, readEntryValues, requiredSlots, trafficNotificationHref, weekSlots, type Campaign,
} from "../lib/traffic/metrics";
import { analyzeCampaigns, analyzeEntry, effectiveValues, headlineKinds, renewalMessage, weeklyMessage, whatsappLink } from "../lib/traffic/analysis";

const campaign = (id: string, objective: string, extra: Partial<Campaign> = {}): Campaign => ({ id, name: id, objective, active: true, metrics: presetMetrics(objective), ...extra });

// 2026-12-15 is a Tuesday, 2026-12-18 a Friday.
test("Tuesday/Friday checkpoints, current slot and pending slots respect the status date", () => {
  assert.deepEqual(weekSlots("2026-12-16"), ["2026-12-15", "2026-12-18"]);
  assert.deepEqual(weekSlots("2026-12-20"), ["2026-12-15", "2026-12-18"]);
  assert.equal(currentSlot("2026-12-14"), "2026-12-11");
  assert.equal(currentSlot("2026-12-16"), "2026-12-15");
  assert.equal(currentSlot("2026-12-19"), "2026-12-18");
  assert.ok(isSlotDate("2026-12-15") && isSlotDate("2026-12-18") && !isSlotDate("2026-12-16") && !isSlotDate("2026-02-31"));
  assert.deepEqual(requiredSlots("2026-12-16", null), ["2026-12-08", "2026-12-11", "2026-12-15"]);
  assert.deepEqual(requiredSlots("2026-12-16", "2026-12-12"), ["2026-12-15"]);
  assert.deepEqual(pendingSlots("2026-12-18", "2026-12-01", ["2026-12-08", "2026-12-15"]), ["2026-12-11", "2026-12-18"]);
});

test("metric tables are validated and custom metrics need safe ids", () => {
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
});

test("a client can run several campaigns, each with its own objective and table", () => {
  const campaigns = normalizeCampaigns([
    { id: "camp_vip001", name: "Grupo VIP", objective: "grupo_vip", metrics: [{ kind: "spend" }, { kind: "joins" }] },
    { id: "camp_brand01", name: "Reconhecimento", objective: "reconhecimento", active: false, metrics: [{ kind: "reach" }] },
  ]);
  assert.equal(campaigns.length, 2);
  assert.equal(campaigns[1].active, false);
  assert.throws(() => normalizeCampaigns([{ id: "camp_x", name: "", objective: "vendas" }]), /Identificador|nome/);
  assert.throws(() => normalizeCampaigns([{ id: "camp_abcd1", name: "A", objective: "nada" }]), /objetivo/);
  assert.throws(() => normalizeCampaigns([{ id: "camp_abcd1", name: "A", objective: "vendas" }, { id: "camp_abcd1", name: "B", objective: "vendas" }]), /repetida/);
  const values = normalizeEntryValues({ camp_vip001: { spend: "120,50", joins: 40, hacked: 1 }, camp_ghost: { spend: 1 } }, campaigns);
  assert.deepEqual(values, { camp_vip001: { spend: 120.5, joins: 40 } });
});

test("data saved before campaigns existed keeps working as the main campaign", () => {
  const legacy = readCampaigns([{ id: "spend", kind: "spend", label: "Valor investido", unit: "currency", direction: "higher", target: null }], "whatsapp");
  assert.equal(legacy.length, 1);
  assert.equal(legacy[0].id, "main"); assert.equal(legacy[0].objective, "whatsapp"); assert.equal(legacy[0].metrics[0].kind, "spend");
  assert.deepEqual(readEntryValues({ spend: 300, conversations: 20 }), { main: { spend: 300, conversations: 20 } });
  assert.deepEqual(readEntryValues({ camp_vip001: { joins: 4 } }), { camp_vip001: { joins: 4 } });
  assert.deepEqual(readCampaigns("garbage"), []);
});

test("inactive traffic requires a reason and owners must exist", () => {
  assert.throws(() => normalizeProfile({ status: "inativo" }), /motivo/);
  assert.equal(normalizeProfile({ status: "inativo", inactiveReason: "sem_saldo" }).inactiveReason, "sem_saldo");
  assert.equal(normalizeProfile({ status: "ativo", inactiveReason: "sem_saldo" }).inactiveReason, "");
  assert.throws(() => normalizeProfile({ status: "ativo", ownerId: "ghost" }, new Set(["real"])), /Responsável/);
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

test("derived metrics follow the campaign objective and never override typed values", () => {
  const metrics = presetMetrics("whatsapp");
  const values = effectiveValues(metrics, { spend: 300, impressions: 20000, clicks: 400, conversations: 40, cpc: 0.9 }, "whatsapp");
  assert.equal(values.ctr, 2); assert.equal(values.cpm, 15); assert.equal(values.cpc, 0.9);
  assert.equal(values.costPerConversation, 7.5); assert.equal(values.conversionRate, 10);
  const vip = effectiveValues(presetMetrics("grupo_vip"), { spend: 200, clicks: 100, joins: 40 }, "grupo_vip");
  assert.equal(vip.costPerJoin, 5); assert.equal(vip.conversionRate, 40);
  assert.deepEqual(headlineKinds("grupo_vip"), ["joins", "costPerJoin", "ctr", "spend"]);
});

test("cheap clicks with poor conversion point to the destination, not the creative", () => {
  const result = analyzeEntry(presetMetrics("whatsapp"), { spend: 300, impressions: 20000, clicks: 400, conversations: 20 }, "whatsapp");
  const insight = result.insights.find(item => item.title === "O criativo atrai, mas o destino não converte");
  assert.ok(insight, JSON.stringify(result.insights));
  assert.match(insight!.detail, /WhatsApp/);
  const vip = analyzeEntry(presetMetrics("grupo_vip"), { spend: 300, impressions: 20000, clicks: 400, joins: 10 }, "grupo_vip");
  assert.match(vip.insights[0].detail, /grupo/);
});

test("weak CTR with cheap auction blames the creative; healthy campaigns are recognised", () => {
  const weak = analyzeEntry(presetMetrics("formulario"), { spend: 200, impressions: 25000, clicks: 100, leads: 12 }, "formulario");
  assert.ok(weak.insights.some(item => item.title === "O criativo não chama atenção"));
  const healthy = analyzeEntry(presetMetrics("formulario"), { spend: 200, impressions: 12000, reach: 7000, clicks: 240, leads: 36 }, "formulario");
  assert.equal(healthy.level, "otimo");
});

test("client score averages active campaigns weighted by spend and ignores paused ones", () => {
  const good = campaign("camp_good01", "formulario"), bad = campaign("camp_bad001", "whatsapp"), paused = campaign("camp_off001", "whatsapp", { active: false });
  const result = analyzeCampaigns([good, bad, paused], {
    camp_good01: { spend: 300, impressions: 12000, clicks: 240, leads: 36 },
    camp_bad001: { spend: 100, impressions: 20000, clicks: 100, conversations: 2 },
    camp_off001: { spend: 999, impressions: 1, clicks: 1, conversations: 0 },
  });
  assert.equal(result.campaigns.length, 2);
  const [first, second] = result.campaigns.map(item => item.analysis!.score!);
  assert.equal(result.score, Math.round((first * 300 + second * 100) / 400));
});

test("targets replace market references and trends compare with the previous checkpoint", () => {
  const metrics = normalizeMetrics([{ kind: "spend" }, { kind: "conversations" }, { kind: "costPerConversation", target: 5 }]);
  const result = analyzeEntry(metrics, { spend: 400, conversations: 50 }, "whatsapp", { spend: 300, conversations: 60 });
  const cost = result.signals.find(signal => signal.kind === "costPerConversation")!;
  assert.equal(cost.reference, "meta R$ 5,00");
  assert.equal(cost.grade, 0);
  assert.ok(result.insights.some(item => item.title === "Custo por resultado subiu"));
});

test("Friday message groups metrics per campaign with week-over-week changes", () => {
  const vip: Campaign = { id: "camp_vip001", name: "Grupo VIP", objective: "grupo_vip", active: true, metrics: normalizeMetrics([{ kind: "spend" }, { kind: "joins" }, { kind: "costPerJoin" }]) };
  const sales: Campaign = { id: "camp_sale01", name: "Vendas", objective: "vendas", active: true, metrics: normalizeMetrics([{ kind: "spend" }, { kind: "sales" }]) };
  const text = weeklyMessage({ clientName: "Padaria Sol", campaigns: [vip, sales], entry: { camp_vip001: { spend: 300, joins: 60 }, camp_sale01: { spend: 100, sales: 4 } }, previous: { camp_vip001: { spend: 300, joins: 40 } }, periodLabel: "semana até 18/12" });
  assert.match(text, /Padaria Sol/);
  assert.match(text, /\*Grupo VIP\* \(Grupo VIP\)/);
  assert.match(text, /Entradas no grupo: 60 \(▲ 50%, melhor/);
  assert.match(text, /Custo por entrada: R\$\s5,00 \(▼ 33%, melhor/);
  assert.match(text, /\*Vendas\* \(Vendas\)\n• Valor investido: R\$\s100,00\n• Quantidade de vendas: 4/);
  assert.match(renewalMessage("Padaria Sol", "sem_saldo"), /saldo da conta de anúncios acabou/);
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

test("changing a campaign objective swaps the result metrics and keeps the rest", () => {
  const custom = { id: "custom_abcd", kind: "custom", label: "Visitas", unit: "number" as const, direction: "higher" as const, target: null };
  const whatsapp = [...presetMetrics("whatsapp").map(metric => metric.kind === "cpc" ? { ...metric, target: 1.2 } : metric), custom];
  assert.equal(metricsMismatch(whatsapp, "vendas"), true);
  const sales = retargetMetrics(whatsapp, "vendas");
  const kinds = sales.map(metric => metric.kind);
  assert.ok(!kinds.includes("conversations") && !kinds.includes("costPerConversation"));
  for (const kind of ["sales", "costPerSale", "revenue", "roas", "spend", "clicks"]) assert.ok(kinds.includes(kind), kind);
  assert.equal(sales.find(metric => metric.kind === "cpc")?.target, 1.2);
  assert.ok(sales.some(metric => metric.id === "custom_abcd"));
  assert.equal(metricsMismatch(sales, "vendas"), false);
  assert.equal(metricsMismatch(presetMetrics("whatsapp", true), "whatsapp"), false);
});
