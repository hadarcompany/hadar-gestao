import { prisma } from "@/lib/prisma";
import { workflowAuth, workflowError } from "@/lib/workflows/http";
import { isAdmin } from "@/lib/permissions";
import { getAsaasConfig } from "@/lib/asaas";
export async function GET(req: Request) {
  const access = await workflowAuth(req, "/api/clients/asaas-settings"); if (access.response) return access.response;
  if (!isAdmin(access.auth!)) return Response.json({ error: "Somente administradores." }, { status: 403 });
  const [setting, config] = await Promise.all([prisma.workflowSetting.findUnique({ where: { key: "asaas-customer-auto-sync" } }), getAsaasConfig()]);
  return Response.json({ enabled: (setting?.value as { enabled?: boolean })?.enabled || false, configured: config.configured });
}
export async function POST(req: Request) {
  const access = await workflowAuth(req, "/api/clients/asaas-settings"); if (access.response) return access.response;
  if (!isAdmin(access.auth!)) return Response.json({ error: "Somente administradores." }, { status: 403 });
  try { const body = await req.json(); if (typeof body.enabled !== "boolean") throw new Error("Configuração inválida."); if (body.enabled && !(await getAsaasConfig()).configured) throw new Error("Configure o Asaas desta agência antes de ativar a sincronização."); await prisma.workflowSetting.upsert({ where: { key: "asaas-customer-auto-sync" }, create: { key: "asaas-customer-auto-sync", value: { enabled: body.enabled } }, update: { value: { enabled: body.enabled } } }); return Response.json({ ok: true }); }
  catch (error) { return workflowError(error); }
}
