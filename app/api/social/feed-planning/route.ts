import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { failure, requireClient, SocialError, socialAuth } from "@/lib/social/core";
import { dayDate } from "@/lib/social/schedule";
import { FEED_IMAGE_MAX_BYTES, feedImageType } from "@/lib/social/feed-planning";

const route = "/api/social/feed-planning";
const select = { id: true, title: true, format: true, plannedOn: true, updatedAt: true };
const headers = { "Cache-Control": "private, no-store" };
const maxBody = FEED_IMAGE_MAX_BYTES + 16384;
const quota = 128 * FEED_IMAGE_MAX_BYTES;

async function readForm(request: Request) {
  const tooLarge = new SocialError("A imagem preparada deve ter até 1 MB.", 413);
  if (Number(request.headers.get("content-length")) > maxBody) throw tooLarge;
  const reader = request.body?.getReader();
  if (!reader) throw new SocialError("Envio inválido.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    length += part.value.length;
    if (length > maxBody) {
      await reader.cancel().catch(() => {});
      throw tooLarge;
    }
    chunks.push(part.value);
  }
  return new Response(Buffer.concat(chunks), { headers: request.headers }).formData()
    .catch(() => { throw new SocialError("Envio inválido."); });
}

export async function GET(request: Request) {
  const access = await socialAuth(request, route);
  if (access.response) return access.response;
  try {
    const query = new URL(request.url).searchParams;
    const clientId = await requireClient(query.get("clientId"));
    const id = query.get("id");
    if (id) {
      const item = await prisma.socialFeedPreview.findUnique({
        where: { id, clientId },
        select: { image: true, imageMime: true },
      });
      if (!item) throw new SocialError("Imagem não encontrada.", 404);
      return new Response(Buffer.from(item.image), { headers: {
        ...headers,
        "Content-Type": item.imageMime,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cross-Origin-Resource-Policy": "same-origin",
      } });
    }
    const month = query.get("month") || "";
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new SocialError("Mês inválido.");
    const page = Number(query.get("page") || 0);
    if (!Number.isSafeInteger(page) || page < 0 || page > 1000) throw new SocialError("Página inválida.");
    const term = (query.get("search") || "").trim().slice(0, 120);
    const limit = 24;
    const rows = await prisma.socialFeedPreview.findMany({
      where: {
        clientId,
        OR: [{ plannedOn: { startsWith: month + "-" } }, { plannedOn: null }],
        ...(term ? { title: { contains: term, mode: "insensitive" } } : {}),
      },
      orderBy: [{ plannedOn: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }, { id: "desc" }],
      select, take: limit + 1, skip: limit * page,
    });
    return Response.json({ posts: rows.slice(0, limit), more: rows.length > limit }, { headers });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  return save(request);
}

export async function PATCH(request: Request) {
  return save(request, true);
}

async function save(request: Request, editing = false) {
  const access = await socialAuth(request, route);
  if (access.response) return access.response;
  try {
    const form = await readForm(request);
    const clientId = await requireClient(form.get("clientId"));
    const id = new URL(request.url).searchParams.get("id");
    if (editing && !id) throw new SocialError("Identifique a prévia.");
    const title = String(form.get("title") || "").trim();
    if (!title || title.length > 120) throw new SocialError("Informe um título de até 120 caracteres.");
    const format = form.get("format");
    if (format !== "POST" && format !== "REEL") throw new SocialError("Selecione o formato.");
    const plannedOn = form.get("plannedOn") ? dayDate(form.get("plannedOn")) : null;

    const file = form.get("file");
    let imageData: { image: Uint8Array<ArrayBuffer>; bytes: number; imageMime: string } | null = null;
    if (file !== null) {
      if (!(file instanceof File) || !file.size || file.size > FEED_IMAGE_MAX_BYTES)
        throw new SocialError("Selecione uma imagem de até 1 MB após a preparação.");
      const image = new Uint8Array(await file.arrayBuffer());
      const imageMime = feedImageType(image);
      if (!imageMime || imageMime !== file.type) throw new SocialError("Use uma imagem JPG, PNG ou WebP válida.");
      imageData = { image, imageMime, bytes: image.length };
    }
    if (!editing && !imageData) throw new SocialError("Selecione uma imagem.");

    const item = await prisma.$transaction(async (tx) => {
      if (imageData) await tx.$executeRaw`SELECT pg_advisory_xact_lock(771231072)`;
      const existing = id && editing ? await tx.socialFeedPreview.findUnique({ where: { id, clientId }, select: { bytes: true } }) : null;
      if (editing && !existing) throw new SocialError("Prévia não encontrada.", 404);
      if (imageData) {
        const { _sum } = await tx.socialFeedPreview.aggregate({ _sum: { bytes: true } });
        if ((_sum.bytes || 0) - (existing?.bytes || 0) + imageData.bytes > quota)
          throw new SocialError("O planejamento do feed atingiu o limite. Exclua imagens antigas para liberar espaço.", 409);
      }
      const fields = { title, format, plannedOn };
      return editing
        ? tx.socialFeedPreview.update({ where: { id: id!, clientId }, data: { ...fields, ...imageData }, select })
        : tx.socialFeedPreview.create({ data: { ...fields, ...imageData!, clientId }, select });
    });
    return Response.json(item, { status: editing ? 200 : 201, headers });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025")
      return failure(new SocialError("Prévia não encontrada.", 404));
    return failure(error);
  }
}

export async function DELETE(request: Request) {
  const access = await socialAuth(request, route);
  if (access.response) return access.response;
  try {
    const query = new URL(request.url).searchParams;
    const clientId = await requireClient(query.get("clientId"));
    const id = query.get("id");
    if (!id) throw new SocialError("Identifique a prévia.");
    const { count } = await prisma.socialFeedPreview.deleteMany({ where: { id, clientId } });
    if (!count) throw new SocialError("Prévia não encontrada.", 404);
    return Response.json({ deleted: true }, { headers });
  } catch (error) { return failure(error); }
}
