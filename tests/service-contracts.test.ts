import { test } from "node:test";
import assert from "node:assert/strict";
import { contractInMonth, contractLastDay, contractRenewal, contractState, serviceCategory, serviceCategoryInput, servicePortfolio, type ServiceContract } from "../lib/service-contracts";
import { quickServiceAllowed, quickServiceInput } from "../lib/service-registration";
import type { AuthUser } from "../types/auth";

const contract: ServiceContract = { id: "totem-1", clientId: "client-1", client: { id: "client-1", name: "Cliente do totem" }, type: "RECURRING", fixedTerm: true, category: "Totem", name: "Totem da Hadar", monthlyValue: 100.10, contractMonths: 3, startDate: "2026-12-09", nextRenewal: "2027-03-09", status: "IN_PROGRESS", metaAds: false, googleAds: false };

test("contratos legados ativos continuam após o prazo de renovação até cancelamento explícito", () => {
  const legacy = { ...contract, fixedTerm: false };
  assert.equal(contractInMonth(legacy, "2028-12"), true);
  assert.equal(contractState(legacy, "2028-12-09"), "IN_PROGRESS");
  assert.equal(contractLastDay(legacy), null);
  assert.equal(contractInMonth({ ...legacy, status: "CHURN" }, "2028-12"), false);
  assert.equal(contractInMonth({ ...legacy, startDate: "2029-01-01" }, "2028-12"), false);
});
const body = { type: "RECURRING", quickClientName: "  Cliente   Totem ", category: "Totem", monthlyValue: "150,25", contractMonths: "3", startDate: "2026-12-09", creationId: "81d51496-b22b-4ebf-a924-9468d0067fdd" };

test("três meses geram três mensalidades, incluindo início no meio do mês e virada do ano", () => {
  assert.deepEqual(["2026-11", "2026-12", "2027-01", "2027-02", "2027-03"].map(m => contractInMonth(contract, m)), [false, true, true, true, false]);
  assert.equal(contractLastDay(contract), "2027-03-08");
  assert.throws(() => contractInMonth(contract, "2026-13"));
  assert.throws(() => contractInMonth(contract, "invalid"));
});

test("meses curtos respeitam o calendário e a vigência não muda pelo fuso", () => {
  const short = { ...contract, startDate: "2026-01-31T00:00:00.000Z", contractMonths: 1, nextRenewal: "2026-03-03" };
  assert.equal(contractRenewal(short.startDate, 1)?.toISOString(), "2026-02-28T00:00:00.000Z");
  assert.equal(contractLastDay(short), "2026-02-27");
  assert.equal(contractState(short, "2026-01-30"), "SCHEDULED");
  assert.equal(contractState(short, "2026-02-27"), "IN_PROGRESS");
  assert.equal(contractState(short, "2026-02-28"), "EXPIRED");
  assert.equal(contractState({ ...short, status: "CANCELLED" }, "2026-02-01"), "CANCELLED");
});

test("totais por serviço contam cada contrato uma vez, clientes únicos e todos os centavos", () => {
  const another = { ...contract, id: "totem-2", monthlyValue: 200.20 };
  const traffic = { ...contract, id: "traffic", category: "Tráfego pago", monthlyValue: 1000 };
  const cancelled = { ...contract, id: "cancelled", status: "CANCELLED", monthlyValue: 500 };
  const future = { ...contract, id: "future", startDate: "2027-01-01", monthlyValue: 800 };
  const groups = servicePortfolio([contract, contract, another, traffic, cancelled, future, { ...contract, id: "avulso", type: "FREELANCER" }], "2026-12");
  assert.equal(groups.length, 2);
  const totem = groups.find(g => g.category === "Totem")!;
  assert.equal(totem.monthly, 300.30);
  assert.equal(totem.clients, 1);
  assert.equal(totem.active.length, 2);
  assert.equal(totem.contracts.length, 4);
  assert.equal(groups.find(g => g.category === "Tráfego pago")?.monthly, 1000);
});

test("contratos sem prazo permanecem previstos e categorias existentes não são sobrescritas", () => {
  assert.equal(contractInMonth({ ...contract, contractMonths: null, nextRenewal: null }, "2030-01"), true);
  assert.equal(serviceCategory({ ...contract, category: "Painel do shopping" }), "Painel do shopping");
  assert.equal(serviceCategory({ ...contract, category: null }), "Totem");
  assert.equal(serviceCategory({ ...contract, category: null, name: "Gestão de tráfego pago" }), "Tráfego pago");
  assert.equal(serviceCategory({ ...contract, category: null, name: "Gestão de redes sociais" }), "Social media");
  assert.equal(serviceCategoryInput("  Totem  físico "), "Totem físico");
  assert.throws(() => serviceCategoryInput("x".repeat(81)));
});

test("cadastro rápido aceita só os dados essenciais e rejeita datas, valores e duração inválidos", () => {
  const input = quickServiceInput(body);
  assert.equal(input.clientName, "Cliente Totem");
  assert.equal(input.data.monthlyValue, 150.25);
  assert.equal(input.data.contractMonths, 3);
  assert.equal(input.data.fixedTerm, true);
  assert.equal(input.data.nextRenewal?.toISOString(), "2027-03-09T00:00:00.000Z");
  assert.equal(input.data.id, `manual_${body.creationId}`);
  for (const changes of [{ quickClientName: "" }, { monthlyValue: -1 }, { monthlyValue: "1.001" }, { monthlyValue: 0 }, { contractMonths: 0 }, { contractMonths: 1.5 }, { contractMonths: true }, { category: "" }, { startDate: "2026-02-30" }, { clientId: "existing" }, { creationId: "invalid" }]) assert.throws(() => quickServiceInput({ ...body, ...changes }));
});

test("cadastro rápido exige acesso a clientes, serviços e valores e fica restrito à Hadar", () => {
  const admin: AuthUser = { id: "admin", name: "Admin", email: "admin@example.test", image: null, role: "ADMIN", permissions: null };
  assert.equal(quickServiceAllowed(admin, "hadar"), true);
  assert.equal(quickServiceAllowed(admin, "insider"), false);
  const member = { ...admin, role: "MEMBER" as const, permissions: { servicos: "edit" as const, clientes: "edit" as const, financeiro: "view" as const } };
  assert.equal(quickServiceAllowed(member, "hadar"), false);
  assert.equal(quickServiceAllowed({ ...member, permissions: { ...member.permissions, financeiro: "edit" } }, "hadar"), true);
});
