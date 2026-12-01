import { prisma } from "@/lib/prisma";
import { workflowAuth, workflowError, text } from "@/lib/workflows/http";
import { isAdmin } from "@/lib/permissions";
import { labelRuleKey, parseLabelRule } from "@/lib/workflows/label-assignment";
const route = "/api/task-automations";
export async function GET(req: Request) {
  const access = await workflowAuth(req, route); if (access.response) return access.response;
  if (!isAdmin(access.auth!)) return Response.json({ error: "Somente administradores configuram automações." }, { status: 403 });
  const settings = await prisma.workflowSetting.findMany({ where: { key: { startsWith: "label-assignment:" } }, select: { key: true, value: true } });
  return Response.json(settings.map(setting => ({ labelId: setting.key.slice("label-assignment:".length), ...parseLabelRule(setting.value) })), { headers: { "Cache-Control": "private, no-store" } });
}
export async function PUT(req: Request) {
  const access = await workflowAuth(req, route); if (access.response) return access.response;
  if (!isAdmin(access.auth!)) return Response.json({ error: "Somente administradores configuram automações." }, { status: 403 });
  try {
    const body = await req.json(), labelId = text(body.labelId, 100, true), rule = parseLabelRule(body);
    if (!await prisma.taskLabel.findUnique({ where: { id: labelId } })) throw Error("Selecione uma etiqueta existente.");
    if (await prisma.user.count({ where: { id: { in: rule.userIds } } }) !== rule.userIds.length) throw Error("Selecione responsáveis existentes na equipe.");
    await prisma.workflowSetting.upsert({ where: { key: labelRuleKey(labelId) }, create: { key: labelRuleKey(labelId), value: { ...rule } }, update: { value: { ...rule } } });
    return Response.json({ labelId, ...rule });
  } catch (error) { return workflowError(error); }
}
