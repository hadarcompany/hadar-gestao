import { prisma } from "@/lib/prisma";
import { workflowAuth, workflowError, text } from "@/lib/workflows/http";
import { materialsEnabled, materialLinkUrl, newLinkId } from "@/lib/materials/server";
import { isAdmin } from "@/lib/permissions";
const route = "/api/clients/material-form";
export async function GET(req: Request) {
  const access = await workflowAuth(req, route); if (access.response) return access.response;
  if (!isAdmin(access.auth!)) return Response.json({ error: "Somente administradores." }, { status: 403 });
  const [link, routing] = await Promise.all([prisma.clientMaterialLink.findUnique({ where: { agencyKey: "primary" } }), prisma.workflowSetting.findUnique({ where: { key: "material-routing" } })]);
  return Response.json({ configured: materialsEnabled(), url: link && materialsEnabled() ? materialLinkUrl(link.id) : null, enabled: link?.enabled || false, routing: routing?.value || {} });
}
export async function POST(req: Request) {
  const access = await workflowAuth(req, route); if (access.response) return access.response;
  if (!isAdmin(access.auth!)) return Response.json({ error: "Somente administradores." }, { status: 403 });
  try {
    const body = await req.json();
    const editorId = text(body.editorId, 100, true), readyId = text(body.readyId, 100, true);
    if (await prisma.user.count({ where: { id: { in: [...new Set([editorId, readyId])] } } }) !== new Set([editorId, readyId]).size) throw new Error("Selecione responsáveis existentes na equipe.");
    if (!materialsEnabled()) throw new Error("O armazenamento de materiais precisa ser configurado nesta agência.");
    const link = await prisma.$transaction(async tx => {
      await tx.workflowSetting.upsert({ where: { key: "material-routing" }, create: { key: "material-routing", value: { editorId, readyId } }, update: { value: { editorId, readyId } } });
      return tx.clientMaterialLink.upsert({ where: { agencyKey: "primary" }, create: { id: newLinkId(), agencyKey: "primary", createdById: access.auth!.id, enabled: body.enabled !== false }, update: { enabled: body.enabled !== false } });
    });
    return Response.json({ url: materialLinkUrl(link.id), enabled: link.enabled });
  } catch (error) { return workflowError(error); }
}
