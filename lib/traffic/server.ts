import { prisma } from "../prisma";
import { loadMediaIndex } from "../media";
import { instanceBrand } from "../instance-brand";
import { addDaysToKey, getTodayKey } from "../dates";
import { canView, isAdmin } from "../permissions";
import { operationFields } from "../client-operations";
import { analyzeCampaigns, levelOf } from "./analysis";
import { RENEWAL_REASONS, pendingSlots, readCampaigns, readEntryValues, slotLabel, tracksMetrics, weekSlots } from "./metrics";
import type { AuthUser } from "@/types/auth";

/** Every client-care route and notification exists only in the Hadar instance. */
export const trafficEnabled = () => instanceBrand() === "hadar";

const notFound = () => Response.json({ error: "Não encontrado." }, { status: 404 });
export const trafficGate = () => trafficEnabled() ? null : notFound();

type HealthScore = {
  satisfactionDelivery: number; serviceQuality: number; deadlineCompliance: number; perceivedResult: number; npsScore: number;
  respondsTimely: number; changeVolume: number; complaints: number; outOfScope: number; financiallyWorth: number;
};
const round = (value: number) => Math.round(value * 10) / 10;
export function healthAverages(score: HealthScore) {
  return {
    churnAvg: round((score.satisfactionDelivery + score.serviceQuality + score.deadlineCompliance + score.perceivedResult + score.npsScore) / 5),
    qualityAvg: round((score.respondsTimely + score.changeVolume + score.complaints + score.outOfScope + score.financiallyWorth) / 5),
    npsScore: score.npsScore,
  };
}

export const HEALTH_FIELDS = [
  "satisfactionDelivery", "serviceQuality", "deadlineCompliance", "perceivedResult", "npsScore",
  "respondsTimely", "changeVolume", "complaints", "outOfScope", "financiallyWorth",
] as const;

/** List of active clients with traffic status, Tuesday/Friday follow-up and the month's NPS. */
export async function careSummary(today = getTodayKey()) {
  const [year, month] = today.split("-").map(Number);
  const since = addDaysToKey(today, -60);
  const [clients, scores] = await Promise.all([
    prisma.client.findMany({
      where: { status: "ACTIVE" }, orderBy: { name: "asc" },
      select: {
        id: true, name: true,
        operations: { select: { fields: true } },
        trafficProfile: true,
        trafficEntries: { where: { slotDate: { gte: since } }, orderBy: { slotDate: "desc" }, select: { slotDate: true, values: true } },
      },
    }),
    prisma.clientHealthScore.findMany({ where: { month, year } }),
  ]);
  const media = await loadMediaIndex({ users: [], clients: clients.map(client => client.id) });
  const scoreByClient = new Map(scores.map(score => [score.clientId, score]));
  const slots = weekSlots(today);
  return {
    today, month, year, weekSlots: slots,
    clients: clients.map(client => {
      const profile = client.trafficProfile;
      const status = profile?.status || "";
      const active = tracksMetrics(status);
      const filled = client.trafficEntries.map(entry => entry.slotDate);
      const campaigns = readCampaigns(profile?.metrics, profile?.objective);
      const values = client.trafficEntries.map(entry => readEntryValues(entry.values));
      // Oldest → newest score history for the sparkline (last 8 checkpoints).
      const history = active ? client.trafficEntries.slice(0, 8).map((entry, index) => ({ slotDate: entry.slotDate, score: analyzeCampaigns(campaigns, values[index], values[index + 1]).score })).reverse() : [];
      const latest = history[history.length - 1];
      const operation = operationFields(client.operations?.fields);
      const score = scoreByClient.get(client.id);
      return {
        id: client.id, name: client.name,
        logoUrl: media.logo(client.id),
        traffic: profile ? {
          status, inactiveReason: profile.inactiveReason, ownerId: profile.ownerId,
          campaigns: campaigns.filter(campaign => campaign.active).map(campaign => ({ name: campaign.name, objective: campaign.objective })),
          configured: campaigns.some(campaign => campaign.active && campaign.metrics.length),
        } : null,
        slots: slots.map(date => ({ date, filled: filled.includes(date), due: date <= today })),
        pending: active ? pendingSlots(today, profile?.statusSince ?? null, filled) : [],
        renewalAlert: status === "inativo" ? RENEWAL_REASONS.has(profile?.inactiveReason || "") : operation.creditStatus === "vencido",
        latest: latest ? { slotDate: latest.slotDate, score: latest.score, level: levelOf(latest.score) } : null,
        history,
        nps: score ? healthAverages(score) : null,
        relationship: { follow: operation.relationship },
      };
    }),
  };
}

/**
 * Lazily creates bell notifications (deduplicated) for the traffic owner — or for
 * administrators when a client has no owner — on missing Tuesday/Friday metrics and
 * accounts paused for lack of balance.
 */
export async function ensureTrafficNotifications(auth: AuthUser, today = getTodayKey()) {
  if (!trafficEnabled() || !canView(auth, "clientes")) return;
  const profiles = await prisma.clientTrafficProfile.findMany({
    where: {
      client: { status: "ACTIVE" },
      AND: [
        { OR: [{ status: "ativo" }, { status: "inativo", inactiveReason: { in: [...RENEWAL_REASONS] } }] },
        isAdmin(auth) ? { OR: [{ ownerId: auth.id }, { ownerId: null }] } : { ownerId: auth.id },
      ],
    },
    select: { clientId: true, status: true, inactiveReason: true, statusSince: true, client: { select: { name: true } } },
    take: 200,
  });
  if (!profiles.length) return;
  const active = profiles.filter(profile => profile.status === "ativo");
  const entries = active.length ? await prisma.clientTrafficEntry.findMany({
    where: { clientId: { in: active.map(profile => profile.clientId) }, slotDate: { gte: addDaysToKey(today, -14) } },
    select: { clientId: true, slotDate: true },
  }) : [];
  const filled = new Map<string, string[]>();
  for (const entry of entries) filled.set(entry.clientId, [...(filled.get(entry.clientId) || []), entry.slotDate]);
  const data = profiles.flatMap(profile => profile.status === "ativo"
    ? pendingSlots(today, profile.statusSince, filled.get(profile.clientId) || []).map(slot => ({
      userId: auth.id, type: "TASK_UPDATE" as const, clientId: profile.clientId,
      title: `Métricas de tráfego: ${profile.client.name}`,
      body: `Preencha as métricas de ${slotLabel(slot)}${slot < today ? " (atrasado)" : ""}.`,
      dedupeKey: `traffic-slot:${profile.clientId}:${slot}:${auth.id}`,
    }))
    : [{
      userId: auth.id, type: "TASK_UPDATE" as const, clientId: profile.clientId,
      title: `Anúncios parados: ${profile.client.name}`,
      body: profile.inactiveReason === "falha_pagamento" ? "Falha no pagamento dos anúncios. Envie o lembrete de renovação ao cliente." : "Conta de anúncios sem saldo. Envie o lembrete de renovação ao cliente.",
      dedupeKey: `traffic-renewal:${profile.clientId}:${profile.inactiveReason}:${profile.statusSince || "-"}:${auth.id}`,
    }]);
  if (data.length) await prisma.notification.createMany({ data, skipDuplicates: true });
}
