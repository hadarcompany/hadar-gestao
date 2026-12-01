import { getServerAuth } from "@/lib/supabase/get-server-auth";
import { guardApiRequest } from "@/lib/api-guard";

export async function workflowAuth(request: Request, route: string, taskId?: string) {
  const auth = await getServerAuth();
  if (!auth) return { response: Response.json({ error: "Entre novamente para continuar." }, { status: 401 }) };
  const denied = await guardApiRequest(auth, request, route, taskId);
  return denied ? { response: denied } : { auth };
}
export function workflowError(error: unknown) {
  const e = error as { message?: string; code?: string };
  if (e.code === "P2025") return Response.json({ error: "Registro não encontrado." }, { status: 404 });
  console.error("WORKFLOW_ERROR", e.code || e.message?.slice(0, 120));
  return Response.json({ error: e.code ? "Não foi possível salvar. Atualize e tente novamente." : e.message || "Não foi possível concluir." }, { status: 400 });
}
export function text(value: unknown, max: number, required = false): string {
  if (value == null && !required) return "";
  if (typeof value !== "string" || value.length > max || (required && !value.trim())) throw new Error("Revise os campos informados.");
  return value.trim();
}
