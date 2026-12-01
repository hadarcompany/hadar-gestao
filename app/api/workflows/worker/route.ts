import { timingSafeEqual } from "node:crypto";
import { runWorkflowWorker } from "@/lib/workflows/worker";
export const runtime = "nodejs";
export const maxDuration = 120;
export async function POST(req: Request) {
  const secret = process.env.WORKFLOW_WORKER_SECRET || "";
  const expected = Buffer.from(`Bearer ${secret}`), actual = Buffer.from(req.headers.get("authorization") || "");
  if (secret.length < 32 || expected.length !== actual.length || !timingSafeEqual(expected, actual)) return Response.json({ error: "Não autorizado." }, { status: 401 });
  try { return Response.json(await runWorkflowWorker(), { headers: { "Cache-Control": "no-store" } }); }
  catch (e) { console.error("WORKFLOW_WORKER_FAILED", (e as { code?: string }).code || "unknown"); return Response.json({ error: "Falha no processamento." }, { status: 500 }); }
}
