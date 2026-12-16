import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { workflowAuth, workflowError, text } from "@/lib/workflows/http";
import { getTodayKey } from "@/lib/dates";
import { loadMediaIndex } from "@/lib/media";
import { HEALTH_FIELDS, healthAverages, trafficGate } from "@/lib/traffic/server";
import { EMPTY_PROFILE, isSlotDate, normalizeEntryValues, normalizeProfile, pendingSlots, readCampaigns, readEntryValues, tracksMetrics } from "@/lib/traffic/metrics";

export const dynamic = "force-dynamic";

const ROUTE = "/api/clients/care";
type Context = { params: Promise<{ clientId: string }> };

function profileView(profile: Awaited<ReturnType<typeof prisma.clientTrafficProfile.findUnique>>) {
  if (!profile) return { ...EMPTY_PROFILE, statusSince: null, version: 0, updatedAt: null };
  return {
    status: profile.status, inactiveReason: profile.inactiveReason, inactiveNote: profile.inactiveNote,
    hasConversionReport: profile.hasConversionReport, ownerId: profile.ownerId,
    notes: profile.notes, campaigns: readCampaigns(profile.metrics, profile.objective), statusSince: profile.statusSince,
    version: profile.version, updatedAt: profile.updatedAt,
  };
}

/** Hadar only: full client-care screen (traffic profile, checkpoints, NPS history). */
export async function GET(req: Request, { params }: Context) {
  const gate = trafficGate(); if (gate) return gate;
  const access = await workflowAuth(req, ROUTE); if (access.response) return access.response;
  try {
    const { clientId } = await params;
    const today = getTodayKey();
    const [client, profile, entries, scores, operations] = await Promise.all([
      prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { id: true, name: true, phone: true } }),
      prisma.clientTrafficProfile.findUnique({ where: { clientId } }),
      prisma.clientTrafficEntry.findMany({ where: { clientId }, orderBy: { slotDate: "desc" }, take: 120 }),
      prisma.clientHealthScore.findMany({ where: { clientId }, orderBy: [{ year: "desc" }, { month: "desc" }], take: 24 }),
      prisma.clientOperations.findUnique({ where: { clientId } }),
    ]);
    const people = [...new Set(entries.flatMap(entry => [entry.updatedById]))];
    const [users, media] = await Promise.all([
      people.length ? prisma.user.findMany({ where: { id: { in: people } }, select: { id: true, name: true } }) : [],
      loadMediaIndex({ users: [], clients: [clientId] }),
    ]);
    const names = new Map(users.map(user => [user.id, user.name]));
    const view = profileView(profile);
    return Response.json({
      today,
      client: { ...client, logoUrl: media.logo(clientId) },
      profile: view,
      pending: tracksMetrics(view.status) ? pendingSlots(today, view.statusSince, entries.map(entry => entry.slotDate)) : [],
      entries: entries.map(entry => ({ slotDate: entry.slotDate, values: readEntryValues(entry.values), notes: entry.notes, updatedAt: entry.updatedAt, updatedBy: names.get(entry.updatedById) || null })),
      scores: scores.map(score => ({ ...score, ...healthAverages(score) })),
      operations,
    });
  } catch (error) { return workflowError(error); }
}

function score(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 5) throw new Error("As notas vão de 0 a 5.");
  return Math.round(number * 10) / 10;
}

export async function PATCH(req: Request, { params }: Context) {
  const gate = trafficGate(); if (gate) return gate;
  const access = await workflowAuth(req, ROUTE); if (access.response) return access.response;
  const auth = access.auth!;
  try {
    const { clientId } = await params;
    const body = await req.json();
    const today = getTodayKey();

    if (body.action === "profile") {
      if (!Number.isSafeInteger(body.version) || body.version < 0) throw new Error("Atualize a página antes de salvar.");
      const ownerId = body.profile?.ownerId;
      const owners = ownerId ? new Set((await prisma.user.findMany({ where: { id: String(ownerId) }, select: { id: true } })).map(user => user.id)) : undefined;
      const input = normalizeProfile(body.profile, owners);
      const saved = await prisma.$transaction(async tx => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"traffic:" + clientId}))`;
        await tx.client.findUniqueOrThrow({ where: { id: clientId }, select: { id: true } });
        const old = await tx.clientTrafficProfile.findUnique({ where: { clientId } });
        if ((old?.version || 0) !== body.version) throw new Error("Outra pessoa alterou este cliente. Atualize a página antes de salvar.");
        // The status date drives Tuesday/Friday charges and renewal reminders.
        const changed = !old || old.status !== input.status || old.inactiveReason !== input.inactiveReason;
        const statusSince = input.status ? (changed ? today : old?.statusSince || today) : null;
        // Campaigns live in the `metrics` JSON column (no schema change); `objective` keeps the first one for reference.
        const { campaigns, ...rest } = input;
        const data = { ...rest, metrics: campaigns as unknown as Prisma.InputJsonArray, objective: campaigns[0]?.objective || "", statusSince, updatedById: auth.id };
        return tx.clientTrafficProfile.upsert({ where: { clientId }, create: { clientId, ...data, version: 1 }, update: { ...data, version: { increment: 1 } } });
      });
      return Response.json(profileView(saved));
    }

    if (body.action === "entry" || body.action === "delete-entry") {
      const slotDate = text(body.slotDate, 10, true);
      if (!isSlotDate(slotDate)) throw new Error("As métricas são registradas nas terças e sextas.");
      if (slotDate > today) throw new Error("Não é possível preencher uma data futura.");
      if (body.action === "delete-entry") {
        await prisma.clientTrafficEntry.deleteMany({ where: { clientId, slotDate } });
        return Response.json({ ok: true });
      }
      const profile = await prisma.clientTrafficProfile.findUnique({ where: { clientId }, select: { metrics: true, objective: true } });
      const campaigns = readCampaigns(profile?.metrics, profile?.objective);
      if (!campaigns.some(campaign => campaign.metrics.length)) throw new Error("Crie uma campanha com métricas antes de preencher.");
      // Keep values already stored for paused campaigns on this date.
      const existing = await prisma.clientTrafficEntry.findUnique({ where: { clientId_slotDate: { clientId, slotDate } }, select: { values: true } });
      const values = { ...readEntryValues(existing?.values), ...normalizeEntryValues(body.values, campaigns.filter(campaign => campaign.active)) };
      if (!Object.keys(values).length) throw new Error("Preencha pelo menos uma métrica.");
      const notes = text(body.notes, 2000);
      const entry = await prisma.clientTrafficEntry.upsert({
        where: { clientId_slotDate: { clientId, slotDate } },
        create: { clientId, slotDate, values, notes, createdById: auth.id, updatedById: auth.id },
        update: { values, notes, updatedById: auth.id },
      });
      return Response.json({ slotDate: entry.slotDate, values: readEntryValues(entry.values), notes: entry.notes, updatedAt: entry.updatedAt, updatedBy: auth.name });
    }

    if (body.action === "nps") {
      const month = Number(body.month), year = Number(body.year);
      if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2020 || year > 2100) throw new Error("Mês inválido.");
      const values = Object.fromEntries(HEALTH_FIELDS.map(field => [field, score(body.scores?.[field])])) as Record<(typeof HEALTH_FIELDS)[number], number>;
      const observations = text(body.observations, 4000) || null;
      await prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { id: true } });
      const saved = await prisma.clientHealthScore.upsert({
        where: { clientId_month_year: { clientId, month, year } },
        create: { clientId, month, year, ...values, observations },
        update: { ...values, observations },
      });
      return Response.json({ ...saved, ...healthAverages(saved) });
    }

    throw new Error("Ação inválida.");
  } catch (error) { return workflowError(error); }
}
