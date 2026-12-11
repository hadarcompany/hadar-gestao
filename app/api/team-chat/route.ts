import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { workflowAuth, text } from "@/lib/workflows/http";
import { withMedia } from "@/lib/media";
import { chatMentionIds, chatMentionMembers } from "@/lib/team-chat";
import { recentTeamActivity } from "@/lib/team-activity";
import { isAdmin } from "@/lib/permissions";
const route = "/api/team-chat";
const headers = { "Cache-Control": "private, no-store" };
class ChatInputError extends Error {}
function chatFailure(error: unknown) {
  // Parsing/database errors can embed a private message. Never log their text.
  if (!(error instanceof ChatInputError)) console.error("TEAM_CHAT_FAILED", (error as { code?: string; name?: string }).code || (error as Error).name);
  return Response.json({ error: error instanceof ChatInputError ? error.message : "Não foi possível concluir. Atualize a conversa e tente novamente." }, { status: 400, headers });
}
const pair = (userId: string, peerId: string) => ({ OR: [{ authorId: userId, recipientId: peerId }, { authorId: peerId, recipientId: userId }] });
async function peer(value: unknown, userId: string) {
  if (value == null || value === "") return null;
  const id = text(value, 100, true);
  if (id === userId || !await prisma.user.findUnique({ where: { id }, select: { id: true } })) throw new ChatInputError("Escolha uma pessoa da equipe para conversar.");
  return id;
}
async function unreadCounts(userId: string) {
  const [group, direct] = await Promise.all([
    prisma.$queryRaw<{ count: number }[]>`SELECT count(*)::int AS count FROM team_messages WHERE "authorId"<>${userId} AND "createdAt">COALESCE((SELECT "lastReadAt" FROM team_presence WHERE "userId"=${userId}),'epoch'::timestamp)`,
    prisma.$queryRaw<{ peerId: string; count: number }[]>`SELECT m."authorId" AS "peerId",count(*)::int AS count FROM team_direct_messages m LEFT JOIN team_direct_reads r ON r."userId"=${userId} AND r."peerId"=m."authorId" WHERE m."recipientId"=${userId} AND m."createdAt">COALESCE(r."lastReadAt",'epoch'::timestamp) GROUP BY m."authorId"`,
  ]);
  return { group: group[0]?.count || 0, direct, unread: (group[0]?.count || 0) + direct.reduce((total, item) => total + item.count, 0) };
}
export async function GET(req: Request) {
  const access = await workflowAuth(req, route); if (access.response) return access.response;
  const userId = access.auth!.id, query = new URL(req.url).searchParams;
  try {
    if (query.get("activity") === "1") {
      if (!isAdmin(access.auth!)) return Response.json({ error: "Somente administradores podem ver a atividade da equipe." }, { status: 403, headers });
      const actor = text(query.get("actor"), 100) || null;
      return Response.json({ events: await recentTeamActivity(actor) }, { headers });
    }
    if (query.get("summary") === "1") return Response.json({ unread: (await unreadCounts(userId)).unread }, { headers });
    if (query.get("directory") === "1") {
      const [counts, users, presence] = await Promise.all([unreadCounts(userId), prisma.user.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }), prisma.teamPresence.findMany({ where: { lastSeenAt: { gt: new Date(Date.now() - 45000) } }, select: { userId: true } })]);
      const online = new Set(presence.map(item => item.userId)), unread = new Map(counts.direct.map(item => [item.peerId, item.count]));
      return Response.json({ unread: counts.unread, groupUnread: counts.group, users: await withMedia(chatMentionMembers(users).map(user => ({ ...user, online: online.has(user.id), unread: unread.get(user.id) || 0 })), "user") }, { headers });
    }
    const peerId = await peer(query.get("peerId"), userId), scope = peerId ? pair(userId, peerId) : {};
    const after = query.get("after"), before = query.get("before");
    if (after && before) throw new ChatInputError("Página de mensagens inválida.");
    const cursorId = after || before;
    const cursor = cursorId ? peerId ? await prisma.teamDirectMessage.findFirst({ where: { id: text(cursorId, 100, true), ...scope }, select: { id: true, createdAt: true } }) : await prisma.teamMessage.findUnique({ where: { id: text(cursorId, 100, true) }, select: { id: true, createdAt: true } }) : null;
    if (cursorId && !cursor) return Response.json({ error: "Mensagem não encontrada nesta conversa." }, { status: 404, headers });
    const page = cursor ? { OR: [{ createdAt: after ? { gt: cursor.createdAt } : { lt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: after ? { gt: cursor.id } : { lt: cursor.id } }] } : {};
    const at = new Date();
    const options = { where: { AND: [scope, page, { createdAt: { lte: at } }] }, select: { id: true, content: true, createdAt: true, author: { select: { id: true, name: true } } }, orderBy: [{ createdAt: after ? "asc" : "desc" }, { id: after ? "asc" : "desc" }] as Prisma.TeamMessageOrderByWithRelationInput[], take: 60 };
    const messages = peerId ? await prisma.teamDirectMessage.findMany(options) : await prisma.teamMessage.findMany(options);
    return Response.json({ at: at.toISOString(), more: messages.length === 60, messages: await withMedia(after ? messages : messages.reverse()) }, { headers });
  } catch (error) { return chatFailure(error); }
}
export async function POST(req: Request) {
  const access = await workflowAuth(req, route); if (access.response) return access.response;
  const userId = access.auth!.id;
  try {
    if (Number(req.headers.get("content-length")) > 20000) throw new ChatInputError("Mensagem muito longa.");
    const raw = await req.text(); if (raw.length > 10000) throw new ChatInputError("Mensagem muito longa.");
    const body = JSON.parse(raw), peerId = await peer(body.peerId, userId);
    if (body.action === "presence") {
      const now = new Date(), readAt = body.readAt ? new Date(body.readAt) : null;
      if (readAt && (Number.isNaN(+readAt) || +readAt > +now)) throw new ChatInputError("Data inválida.");
      await prisma.$transaction(async tx => {
        await tx.teamPresence.upsert({ where: { userId }, create: { userId, lastReadAt: new Date(0) }, update: { lastSeenAt: now } });
        if (readAt && peerId) {
          await tx.teamDirectRead.upsert({ where: { userId_peerId: { userId, peerId } }, create: { userId, peerId, lastReadAt: new Date(0) }, update: {} });
          await tx.teamDirectRead.updateMany({ where: { userId, peerId, lastReadAt: { lt: readAt } }, data: { lastReadAt: readAt } });
        } else if (readAt) await tx.teamPresence.updateMany({ where: { userId, lastReadAt: { lt: readAt } }, data: { lastReadAt: readAt } });
      });
      return Response.json({ ok: true }, { headers });
    }
    const content = text(body.content, 4000, true), requestId = text(body.requestId, 100, true);
    if (!/^[a-f\d-]{36}$/i.test(requestId)) throw new ChatInputError("Identificador inválido.");
    const result = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"team-chat:" + userId}))`;
      const group = await tx.teamMessage.findUnique({ where: { requestId } }), direct = await tx.teamDirectMessage.findUnique({ where: { requestId } });
      const previous = peerId ? direct : group;
      if ((peerId && group) || (!peerId && direct) || (previous && (previous.authorId !== userId || previous.content !== content || (peerId && direct?.recipientId !== peerId)))) throw new ChatInputError("Envio inválido.");
      if (previous) return { id: previous.id, createdAt: previous.createdAt };
      const since = { authorId: userId, createdAt: { gte: new Date(Date.now() - 60000) } };
      const count = await tx.teamMessage.count({ where: since }) + await tx.teamDirectMessage.count({ where: since });
      if (count >= 30) throw new ChatInputError("Aguarde um momento antes de enviar novas mensagens.");
      if (peerId) {
        const message = await tx.teamDirectMessage.create({ data: { authorId: userId, recipientId: peerId, content, requestId } });
        await tx.notification.create({ data: { userId: peerId, type: "TASK_UPDATE", title: `${access.auth!.name} enviou uma mensagem privada`, body: "Abra o chat para ler a mensagem.", dedupeKey: `direct:${message.id}:${userId}` } });
        return { id: message.id, createdAt: message.createdAt };
      }
      const message = await tx.teamMessage.create({ data: { authorId: userId, content, requestId } });
      const users = await tx.user.findMany({ select: { id: true, name: true } });
      for (const id of chatMentionIds(content, users).filter(id => id !== userId)) await tx.notification.create({ data: { userId: id, type: "MENTION", title: `${access.auth!.name} mencionou você no chat da equipe`, body: content.slice(0, 140), dedupeKey: `team:${message.id}:${id}` } });
      return { id: message.id, createdAt: message.createdAt };
    });
    return Response.json(result, { status: 201, headers });
  } catch (error) { return chatFailure(error); }
}
