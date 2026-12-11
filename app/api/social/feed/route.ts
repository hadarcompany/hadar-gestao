import { prisma } from "@/lib/prisma";
import { failure, SocialError, socialAuth } from "@/lib/social/core";
import { editorialFilter } from "@/lib/social/query";
import { signAvailableSocialAsset } from "@/lib/social/storage";
import type { SocialMedia } from "@/lib/social/validation";

export async function GET(request: Request) {
  const access = await socialAuth(request, "/api/social/feed");
  if (access.response) return access.response;
  try {
    const query = new URL(request.url).searchParams;
    const clientId = query.get("clientId");
    if (!clientId || clientId === "all" || !query.get("month")) throw new SocialError("Selecione um cliente e um mês.");
    const page = Number(query.get("page") || 0);
    if (!Number.isSafeInteger(page) || page < 0 || page > 1000) throw new SocialError("Página inválida.");
    const where = await editorialFilter(new URLSearchParams({ clientId, month: query.get("month")!, provider: "INSTAGRAM" }));
    const filter = { ...where, format: { not: "STORY" as const }, status: { not: "CANCELLED" as const } };
    const limit = 24;
    const rows = await prisma.socialPost.findMany({
      where: filter, skip: page * limit, take: limit + 1,
      orderBy: [{ scheduledAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }, { id: "asc" }],
      select: {
        id: true, clientId: true, caption: true, format: true, status: true, scheduledAt: true,
        createdAt: true, media: true, options: true,
        client: { select: { name: true } },
        account: { select: { id: true, name: true, provider: true } },
      },
    });
    const posts = rows.slice(0, limit);
    const references = posts.map(post => {
      const first = (post.media as SocialMedia[] | null)?.[0];
      const cover = (post.options as { coverAssetId?: string } | null)?.coverAssetId;
      return { first, cover };
    });
    const ids = [...new Set(references.flatMap(({ first, cover }) => [first?.id, cover].filter((id): id is string => typeof id === "string")))];
    const assets = ids.length ? await prisma.socialAsset.findMany({ where: { id: { in: ids }, clientId, state: "AVAILABLE" } }) : [];
    const records = new Map(assets.map(asset => [asset.id, asset]));
    const previews = new Map(await Promise.all(assets.map(async asset => [
      asset.id, await signAvailableSocialAsset(asset).catch(() => null),
    ] as const)));
    return Response.json({
      posts: posts.map(({ media: _media, options: _options, ...post }, index) => {
        const { first, cover } = references[index];
        const candidate = (cover && records.get(cover)?.mime === "image/jpeg" && previews.get(cover)) ||
          (first && records.get(first.id)?.path === first.path ? previews.get(first.id) : null);
        return { ...post, previewUrl: candidate || null, previewMime: cover && candidate === previews.get(cover) ? "image/jpeg" : first?.mime ?? null };
      }),
      more: rows.length > limit,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return failure(error); }
}
