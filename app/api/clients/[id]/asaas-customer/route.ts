import { workflowAuth, workflowError } from "@/lib/workflows/http";
import { canEdit } from "@/lib/permissions";
import { syncAsaasCustomer } from "@/lib/workflows/asaas-customer";
type Context = { params: Promise<{ id: string }> };
export const maxDuration = 120;
export async function POST(req: Request, context: Context) {
  const access = await workflowAuth(req, "/api/clients/asaas-customer"); if (access.response) return access.response;
  if (!canEdit(access.auth!, "financeiro")) return Response.json({ error: "É necessário editar o Financeiro para cadastrar ou vincular no Asaas." }, { status: 403 });
  try { const { id } = await context.params; return Response.json({ asaasCustomerId: await syncAsaasCustomer(id) }); }
  catch (error) { return workflowError(error); }
}
