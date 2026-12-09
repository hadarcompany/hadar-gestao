import { prisma } from "@/lib/prisma";
import { workflowAuth, workflowError, text } from "@/lib/workflows/http";
import { documentFileName } from "@/lib/client-document-download";
type Context = { params: Promise<{ id: string }> };
const route = "/api/clients/documents";
const select = { id: true, name: true, url: true, mime: true, bytes: true, createdAt: true, createdBy: { select: { name: true } } } as const;
const MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", "text/plain", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"]);
export async function GET(req: Request, context: Context) {
  const access = await workflowAuth(req, route); if (access.response) return access.response;
  const { id: clientId } = await context.params;
  const file = new URL(req.url).searchParams.get("file");
  if (!file) return Response.json(await prisma.clientDocument.findMany({ where: { clientId }, select, orderBy: { createdAt: "desc" } }));
  const doc = await prisma.clientDocument.findFirst({ where: { id: file, clientId } });
  if (!doc?.data) return Response.json({ error: "Arquivo não encontrado." }, { status: 404 });
  return new Response(Buffer.from(doc.data, "base64"), { headers: { "Content-Type": doc.mime || "application/octet-stream", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(documentFileName(doc.name, doc.mime))}`, "Content-Security-Policy": "sandbox; default-src 'none'", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
}
export async function POST(req: Request, context: Context) {
  const access = await workflowAuth(req, route); if (access.response) return access.response;
  const { id: clientId } = await context.params;
  try {
    await prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { id: true } });
    if (Number(req.headers.get("content-length") || 0) > 3 * 1024 * 1024 + 10000) throw new Error("Use um arquivo de até 3 MB. Para arquivos maiores, adicione o link do Drive.");
    const chunks: Uint8Array[] = []; let length = 0;
    const reader = req.body?.getReader();
    if (!reader) throw new Error("Envie o documento.");
    while (true) {
      const chunk = await reader.read(); if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > 3 * 1024 * 1024 + 10000) { await reader.cancel(); throw new Error("Use um arquivo de até 3 MB."); }
      chunks.push(chunk.value);
    }
    const form = await new Request(req.url, { method: "POST", headers: req.headers, body: Buffer.concat(chunks) }).formData();
    const file = form.get("file"), urlValue = form.get("url");
    const name = text(form.get("name") || (file instanceof File ? file.name : ""), 200, true);
    let data: string | null = null, mime: string | null = null, bytes: number | null = null, url: string | null = null;
    if (file instanceof File) {
      if (!MIME.has(file.type) || file.size <= 0 || file.size > 3 * 1024 * 1024) throw new Error("Formato não aceito ou arquivo maior que 3 MB.");
      bytes = file.size; mime = file.type; data = Buffer.from(await file.arrayBuffer()).toString("base64");
    } else {
      url = text(urlValue, 2000, true);
      if (!/^https?:\/\//i.test(url)) throw new Error("Use um endereço http ou https.");
      new URL(url);
    }
    return Response.json(await prisma.clientDocument.create({ data: { clientId, name, url, data, mime, bytes, createdById: access.auth!.id }, select }), { status: 201 });
  } catch (error) { return workflowError(error); }
}
export async function DELETE(req: Request, context: Context) {
  const access = await workflowAuth(req, route); if (access.response) return access.response;
  const { id: clientId } = await context.params;
  try {
    const body = await req.json();
    await prisma.clientDocument.deleteMany({ where: { id: text(body.id, 100, true), clientId } });
    return Response.json({ ok: true });
  } catch (error) { return workflowError(error); }
}
