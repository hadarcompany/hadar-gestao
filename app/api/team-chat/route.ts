import { prisma } from "@/lib/prisma";
import { workflowAuth, workflowError, text } from "@/lib/workflows/http";
import { withMedia } from "@/lib/media";
import { extractMentions } from "@/lib/notifications";
const route = "/api/team-chat";
export async function GET(req: Request) {
  const access = await workflowAuth(req, route); if (access.response) return access.response;
  const userId = access.auth!.id, query = new URL(req.url).searchParams;
  const presence = await prisma.teamPresence.findUnique({ where: { userId } });
  const unread = await prisma.teamMessage.count({ where: { authorId: { not: userId }, createdAt: { gt: presence?.lastReadAt || new Date(0) } } });
  if (query.get("summary") === "1") return Response.json({ unread });
  const after = query.get("after"), before = query.get("before");
  const cursor = after || before ? await prisma.teamMessage.findUnique({ where: { id: (after || before)! }, select: { id: true, createdAt: true } }) : null;
  const messages = await prisma.teamMessage.findMany({
    where: cursor ? { OR: [{ createdAt: after ? { gt: cursor.createdAt } : { lt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: after ? { gt: cursor.id } : { lt: cursor.id } }] } : {},
    select: { id: true, content: true, createdAt: true, author: { select: { id: true, name: true } } },
    orderBy: [{ createdAt: after ? "asc" : "desc" }, { id: after ? "asc" : "desc" }], take: 60,
  });
  const members = await prisma.teamPresence.findMany({ where: { lastSeenAt: { gt: new Date(Date.now() - 45000) } }, select: { user: { select: { id: true, name: true } } } });
  return Response.json({ unread, at: new Date().toISOString(), more: messages.length === 60, messages: await withMedia(after ? messages : messages.reverse()), online: members.map(m => m.user) }, { headers: { "Cache-Control": "private, no-store" } });
}
export async function POST(req: Request) {
  const access = await workflowAuth(req, route); if (access.response) return access.response;
  const userId = access.auth!.id;
  try {
    const body = await req.json();
    if (body.action === "presence") {
      const readAt = body.readAt ? new Date(body.readAt) : null;
      if (readAt && (Number.isNaN(+readAt) || +readAt > Date.now() + 5000)) throw new Error("Data inválida.");
      await prisma.teamPresence.upsert({ where: { userId }, create: { userId, ...(readAt ? { lastReadAt: readAt } : { lastReadAt: new Date(0) }) }, update: { lastSeenAt: new Date(), ...(readAt ? { lastReadAt: readAt } : {}) } });
      return Response.json({ ok: true });
    }
    const content = text(body.content, 4000, true), requestId = text(body.requestId, 100, true);
    if (!/^[a-f\d-]{36}$/i.test(requestId)) throw new Error("Identificador inválido.");
    const result = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"team-chat:" + userId}))`;
      const previous = await tx.teamMessage.findUnique({ where: { requestId } });
      if (previous) { if (previous.authorId !== userId || previous.content !== content) throw new Error("Envio inválido."); return previous; }
      const count = await tx.teamMessage.count({ where: { authorId: userId, createdAt: { gte: new Date(Date.now() - 60000) } } });
      if (count >= 30) throw new Error("Aguarde um momento antes de enviar novas mensagens.");
      const message = await tx.teamMessage.create({ data: { authorId: userId, content, requestId } });
      const users = await tx.user.findMany({ select: { id: true, name: true } });
      for (const id of extractMentions(content, users).filter(id => id !== userId)) await tx.notification.create({ data: { userId: id, type: "MENTION", title: `${access.auth!.name} mencionou você no chat da equipe`, body: content.slice(0, 140), dedupeKey: `team:${message.id}:${id}` } });
      return message;
    });
    return Response.json(result, { status: 201 });
  } catch (error) { return workflowError(error); }
}
