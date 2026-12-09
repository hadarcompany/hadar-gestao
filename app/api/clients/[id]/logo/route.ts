import { guardApiRequest } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { getServerAuth } from "@/lib/supabase/get-server-auth";
import { prisma } from "@/lib/prisma";
import { dataUrlResponse } from "@/lib/media";
import { imageMimeType, isHeicImage } from "@/lib/image-files";
import { heicToJpeg } from "@/lib/heic";
import { LOGO_MIMES, MAX_LOGO_BYTES } from "@/lib/client-logo";

export const runtime = "nodejs";

export async function POST(req: NextRequest, { params: routeParams }: { params: Promise<{ id: string }> }) {
  const params = await routeParams;
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/clients/[id]/logo");
  if (denied) return denied;

  if (Number(req.headers.get("content-length") || 0) > MAX_LOGO_BYTES + 16384) return NextResponse.json({ error: "O logo deve ter até 2 MB após a preparação. Tente uma imagem menor." }, { status: 413 });
  const reader = req.body?.getReader(); if (!reader) return NextResponse.json({ error: "Selecione uma imagem." }, { status: 400 });
  const chunks: Uint8Array[] = []; let length = 0;
  while (true) {
    const chunk = await reader.read(); if (chunk.done) break;
    length += chunk.value.byteLength;
    if (length > MAX_LOGO_BYTES + 16384) { await reader.cancel(); return NextResponse.json({ error: "O logo deve ter até 2 MB." }, { status: 413 }); }
    chunks.push(chunk.value);
  }
  const formData = await new Request(req.url, { method: "POST", headers: req.headers, body: Buffer.concat(chunks) }).formData().catch(() => null);
  if (!formData) return NextResponse.json({ error: "Selecione uma imagem válida." }, { status: 400 });
  const file = formData.get("file");

  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Nenhum arquivo enviado" }, { status: 400 });
  if (file.size > MAX_LOGO_BYTES || (!isHeicImage(file) && !LOGO_MIMES.has(imageMimeType(file)))) {
    return NextResponse.json({ error: "Use PNG, JPG, WebP, GIF ou SVG de até 2 MB." }, { status: 400 });
  }

  const bytes = await file.arrayBuffer();
  let buffer: Buffer = Buffer.from(bytes);
  let mimeType = imageMimeType(file);
  if (isHeicImage(file)) {
    try {
      buffer = await heicToJpeg(buffer);
      mimeType = "image/jpeg";
    } catch (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 400 });
    }
  }
  if (buffer.byteLength > MAX_LOGO_BYTES) return NextResponse.json({ error: "A imagem convertida ultrapassa 2 MB. Envie uma versão menor." }, { status: 400 });
  const base64 = buffer.toString("base64");
  const dataUrl = `data:${mimeType};base64,${base64}`;

  const client = await prisma.client.update({
    where: { id: params.id },
    data: { logoUrl: dataUrl },
    select: { id: true, updatedAt: true },
  });

  return NextResponse.json({ logoUrl: `/api/clients/${client.id}/logo?v=${client.updatedAt.getTime()}` });
}

export async function DELETE(_req: NextRequest, { params: routeParams }: { params: Promise<{ id: string }> }) {
  const params = await routeParams;
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, _req, "/api/clients/[id]/logo");
  if (denied) return denied;

  await prisma.client.update({
    where: { id: params.id },
    data: { logoUrl: null },
  });

  return NextResponse.json({ ok: true });
}

export async function GET(_req: NextRequest, { params: routeParams }: { params: Promise<{ id: string }> }) {
  const params = await routeParams;
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, _req, "/api/clients/[id]/logo");
  if (denied) return denied;

  const client = await prisma.client.findUnique({ where: { id: params.id }, select: { logoUrl: true } });
  return dataUrlResponse(client?.logoUrl);
}
