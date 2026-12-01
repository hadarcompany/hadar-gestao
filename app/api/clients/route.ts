import { guardApiRequest } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { getServerAuth } from "@/lib/supabase/get-server-auth";
import { prisma } from "@/lib/prisma";
import { withMedia } from "@/lib/media";
import { canView } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/clients");
  if (denied) return denied;

  const mode = req.nextUrl.searchParams.get("view");
  // Dropdowns need identifiers, not briefings and the recent history of every client.
  if (mode === "lookup") {
    return NextResponse.json(await prisma.client.findMany({
      select: { id: true, name: true, status: true },
      orderBy: { name: "asc" },
    }));
  }

  // Selects de tarefas/calendário recebem somente identificação, sem dados privados.
  if (!canView(auth, "clientes")) {
    const clients = await prisma.client.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
    return NextResponse.json(await withMedia(clients, "client"));
  }

  // The detail endpoint still returns the complete briefing, services and history.
  if (mode === "list") {
    const clients = await prisma.client.findMany({
      select: {
        id: true, name: true, email: true, status: true, classification: true,
        contractStartDate: true, renewalDate: true,
        _count: { select: { tasks: true } },
      },
      orderBy: { name: "asc" },
    });
    return NextResponse.json(await withMedia(clients, "client"));
  }

  const clients = await prisma.client.findMany({
    omit: { logoUrl: true },
    include: {
      _count: { select: { tasks: true } },
      interactions: { orderBy: { date: "desc" }, take: 5, include: { author: { select: { name: true } } } },
    },
    orderBy: { name: "asc" },
  });

  return NextResponse.json(await withMedia(clients, "client"));
}

export async function POST(req: NextRequest) {
  const auth = await getServerAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const denied = await guardApiRequest(auth, req, "/api/clients");
  if (denied) return denied;

  const body = await req.json();
  const client = await prisma.client.create({
    data: {
      name: body.name,
      email: body.email ? String(body.email).trim().toLowerCase() : null,
      phone: body.phone || null,
      cpfCnpj: body.cpfCnpj ? String(body.cpfCnpj).replace(/\D/g, "") : null,
      driveLink: body.driveLink || null,
      contractLink: body.contractLink || null,
      briefing: body.briefing || null,
      status: body.status || "ACTIVE",
      contractStartDate: body.contractStartDate ? new Date(body.contractStartDate) : null,
      renewalDate: body.renewalDate ? new Date(body.renewalDate) : null,
      classification: body.classification || null,
    },
  });

  // Cliente que já entra ativo ganha o projeto de onboarding; prospecto só quando virar ativo.
  if (client.status !== "PROSPECT") {
    try {
      const { createClientOnboarding } = await import("@/lib/onboarding");
      await createClientOnboarding(client, auth.id);
    } catch (e) {
      console.error("Falha ao gerar o onboarding do cliente:", e);
    }
  }

  try { const { clientReleased } = await import("@/lib/workflows/client-events"); await clientReleased(client); } catch (e) { console.error("CLIENT_RELEASE_EVENT_FAILED", (e as {code?:string}).code || "unknown"); }
  return NextResponse.json(client, { status: 201 });
}
