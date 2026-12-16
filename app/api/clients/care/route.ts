import { workflowAuth, workflowError } from "@/lib/workflows/http";
import { careSummary, trafficGate } from "@/lib/traffic/server";

export const dynamic = "force-dynamic";

/** Hadar only: traffic and relationship overview of every active client. */
export async function GET(req: Request) {
  const gate = trafficGate(); if (gate) return gate;
  const access = await workflowAuth(req, "/api/clients/care"); if (access.response) return access.response;
  try { return Response.json(await careSummary()); }
  catch (error) { return workflowError(error); }
}
